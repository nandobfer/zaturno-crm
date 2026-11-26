import { randomBytes, randomUUID } from "node:crypto"
import { engramindCodeOf, type EngramindClient } from "@engramind/client/server"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import {
    AGENT_DESCRIPTION,
    AGENT_IDENTITY,
    AGENT_NAME,
    AGENT_SLUG,
    AGENT_TOKEN_SCOPES,
    ASSISTANT_AGENT_DESCRIPTION,
    ASSISTANT_AGENT_IDENTITY,
    ASSISTANT_AGENT_SLUG,
    ASSISTANT_COMPANIES_SUBSCRIPTION_TARGET,
    ASSISTANT_GLOBAL_CHANNEL,
    ASSISTANT_GLOBAL_CHANNEL_DESCRIPTION,
    ASSISTANT_USERS_SUBSCRIPTION_TARGET,
    COMPANIES_SUBSCRIPTION_TARGET,
    ENGRAMIND_APP,
    GARIMPEIRO_AGENT_DESCRIPTION,
    GARIMPEIRO_AGENT_IDENTITY,
    GARIMPEIRO_AGENT_NAME,
    GARIMPEIRO_AGENT_SLUG,
    GARIMPEIRO_COMPANIES_SUBSCRIPTION_TARGET,
    GARIMPEIRO_GLOBAL_CHANNEL,
    GARIMPEIRO_GLOBAL_CHANNEL_DESCRIPTION,
    GARIMPEIRO_GLOBAL_CHANNEL_NAME,
    GLOBAL_CHANNEL,
    GLOBAL_CHANNEL_DESCRIPTION,
    GLOBAL_CHANNEL_NAME,
    assistantGlobalChannelName,
    companyChannel,
    companyChannelName,
} from "../constants"
import type { BootstrapDto, BootstrapStepDto } from "../types"
import { companyDisplayName } from "../display/channel-labels"
import { clientFor, engramindConnection, webhookUrlOf, writeEngramindSecrets, type EngramindConnection } from "./client"
import { ensureChannel, ensureSubscription } from "./channels"
import { ENGRAMIND_STATE_ID, EngramindState, type BootstrapStepRecord } from "./models"
import { AcaoAuditoria, auditEngramind, engramindLog, messageOf, publishEngramind } from "./shared"

/**
 * Configuração automática da rede do Agente Vendedor no Engramind (idempotente; "Repetir configuração
 * automática"). Tudo com o token de app:
 * 1. `whoami` (exige `kind: app` do app `zaturno`);
 * 2. o agente `zaturno/agente-vendedor` (existente é reaproveitado, desativado é reativado);
 * 3. o canal global `zaturno/vendedor/global`, criado pela assinatura exata `inject`, e o prefixo
 *    `zaturno/empresas/*` (`inject`);
 * 4. os canais das empresas existentes (`zaturno/empresas/<companyId>`, assinatura exata `inject`);
 * 5. o token `agent` `read+write+delete`, cifrado na integração (reemitido quando falta, foi revogado,
 *    expirou ou tem outros escopos; o anterior é revogado);
 * 6. o webhook `<URL pública>/api/engramind/webhook` com segredo novo (pulado se já está igual).
 * Cada passo é auditado e logado, sem segredos. Uma falha para no passo e mantém os anteriores.
 * Uma execução por vez em todas as instâncias (trava em `engramind_state.bootstrapLease`); a troca do
 * token do agente ainda é condicional ao id lido (um token concorrente é revogado, nunca fica órfão).
 */

type StepResult = { status: BootstrapStepRecord["status"]; message: string }

export const BOOTSTRAP_STEPS = [
    { id: "whoami", label: "Validar o token do app" },
    { id: "agent", label: AGENT_NAME },
    { id: "subscriptions", label: "Canal global e assinaturas" },
    { id: "companies", label: "Canais das empresas" },
    { id: "token", label: "Token do agente" },
    { id: "assistant-agent", label: "Agente Assistente" },
    { id: "assistant-subscriptions", label: "Canais e assinaturas do Agente Assistente" },
    { id: "assistant-token", label: "Token do Agente Assistente" },
    { id: "garimpeiro-agent", label: "Agente Garimpeiro" },
    { id: "garimpeiro-subscriptions", label: "Canais e assinaturas do Agente Garimpeiro" },
    { id: "garimpeiro-token", label: "Token do Agente Garimpeiro" },
    { id: "webhook", label: "Webhook" },
] as const

type StepId = (typeof BOOTSTRAP_STEPS)[number]["id"]

export class BootstrapTokenError extends Error {}

/** Valida o token configurado: precisa ser `kind: app` do app `zaturno`. */
export async function assertAppToken(client: EngramindClient): Promise<void> {
    const me = await client.whoami()
    if (me.kind !== "app") throw new BootstrapTokenError(`O token configurado é do tipo "${me.kind}": use um token de app (kind: app) do app ${ENGRAMIND_APP}, emitido no Opex.`)
    if (me.app?.slug !== ENGRAMIND_APP) throw new BootstrapTokenError(`O token é do app "${me.app?.slug ?? "?"}": use um token de app do app ${ENGRAMIND_APP}, emitido no Opex.`)
}

/** Agente provisionado pela configuração automática: o Agente Vendedor (ZC-2) e o Agente Assistente (ZC-20). */
interface AgentDescriptor {
    identity: string
    slug: string
    name: () => Promise<string>
    description: string
    /** Campo do segredo na integração e do id em `engramind_state`. */
    secretKey: "agentToken" | "assistantAgentToken" | "garimpeiroAgentToken"
    stateKey: "agentTokenId" | "assistantAgentTokenId" | "garimpeiroAgentTokenId"
    secretOf: (connection: EngramindConnection) => string | null
}

const SALES_AGENT: AgentDescriptor = {
    identity: AGENT_IDENTITY,
    slug: AGENT_SLUG,
    name: async () => AGENT_NAME,
    description: AGENT_DESCRIPTION,
    secretKey: "agentToken",
    stateKey: "agentTokenId",
    secretOf: (connection) => connection.agentToken,
}

/** Nome de exibição configurado em Integrações › Inteligência artificial › Agente Assistente (o slug nunca muda). */
export async function assistantDisplayName(): Promise<string> {
    const { loadAiFeature } = await import("@/features/ai/server/settings")
    return (await loadAiFeature("assistant")).settings.displayName
}

const ASSISTANT_AGENT: AgentDescriptor = {
    identity: ASSISTANT_AGENT_IDENTITY,
    slug: ASSISTANT_AGENT_SLUG,
    name: assistantDisplayName,
    description: ASSISTANT_AGENT_DESCRIPTION,
    secretKey: "assistantAgentToken",
    stateKey: "assistantAgentTokenId",
    secretOf: (connection) => connection.assistantAgentToken,
}

/** Agente Garimpeiro (ZC-50): rede própria `zaturno/garimpeiro/*`, slug fixo. */
const GARIMPEIRO_AGENT: AgentDescriptor = {
    identity: GARIMPEIRO_AGENT_IDENTITY,
    slug: GARIMPEIRO_AGENT_SLUG,
    name: async () => GARIMPEIRO_AGENT_NAME,
    description: GARIMPEIRO_AGENT_DESCRIPTION,
    secretKey: "garimpeiroAgentToken",
    stateKey: "garimpeiroAgentTokenId",
    secretOf: (connection) => connection.garimpeiroAgentToken,
}

async function ensureGarimpeiroSubscriptions(client: EngramindClient): Promise<StepResult> {
    const global = await ensureChannel(GARIMPEIRO_GLOBAL_CHANNEL, { name: GARIMPEIRO_GLOBAL_CHANNEL_NAME, description: GARIMPEIRO_GLOBAL_CHANNEL_DESCRIPTION }, { force: true, client })
    const companies = await ensureSubscription(client, GARIMPEIRO_COMPANIES_SUBSCRIPTION_TARGET, "inject", GARIMPEIRO_AGENT_SLUG)
    return {
        status: "ok",
        message: `Canal global ${global === "created" ? "criado" : global === "restored" ? "restaurado" : "existente"}; prefixo ${GARIMPEIRO_COMPANIES_SUBSCRIPTION_TARGET} ${companies.created ? "assinado" : "já assinado"}`,
    }
}

async function ensureAgent(client: EngramindClient, agent: AgentDescriptor = SALES_AGENT): Promise<StepResult> {
    const name = await agent.name()
    try {
        const created = await client.agents.create({ app: ENGRAMIND_APP, slug: agent.identity, name, description: agent.description })
        if (created.disabled_at) await client.agents.update(agent.slug, { disabled: false })
        return { status: "ok", message: created.created === false ? `${agent.slug} já existia` : `${agent.slug} criado` }
    } catch (error) {
        if (engramindCodeOf(error) !== "SLUG_ALREADY_EXISTS") throw error
        const current = await client.agents.get(agent.slug)
        await client.agents.update(agent.slug, { name, description: agent.description, ...(current.disabled_at ? { disabled: false } : {}) })
        return { status: "ok", message: current.disabled_at ? `${agent.slug} reativado` : `${agent.slug} já existia` }
    }
}

/** Renomeia o Agente Assistente no Engramind (nome de exibição configurado; o slug nunca muda). */
export async function syncAssistantAgentName(name: string): Promise<void> {
    const connection = await engramindConnection()
    if (!connection) return
    const client = clientFor(connection.baseUrl, connection.appToken)
    await client.agents.update(ASSISTANT_AGENT_SLUG, { name })
}

async function ensureAssistantSubscriptions(client: EngramindClient): Promise<StepResult> {
    const name = await assistantDisplayName()
    const global = await ensureChannel(ASSISTANT_GLOBAL_CHANNEL, { name: assistantGlobalChannelName(name), description: ASSISTANT_GLOBAL_CHANNEL_DESCRIPTION }, { force: true, client })
    const companies = await ensureSubscription(client, ASSISTANT_COMPANIES_SUBSCRIPTION_TARGET, "inject", ASSISTANT_AGENT_SLUG)
    const users = await ensureSubscription(client, ASSISTANT_USERS_SUBSCRIPTION_TARGET, "inject", ASSISTANT_AGENT_SLUG)
    const label = (created: boolean) => (created ? "assinado" : "já assinado")
    return {
        status: "ok",
        message: `Canal global ${global === "created" ? "criado" : global === "restored" ? "restaurado" : "existente"}; prefixos ${ASSISTANT_COMPANIES_SUBSCRIPTION_TARGET} ${label(companies.created)} e ${ASSISTANT_USERS_SUBSCRIPTION_TARGET} ${label(users.created)}`,
    }
}

async function ensureBaseSubscriptions(client: EngramindClient): Promise<StepResult> {
    const global = await ensureChannel(GLOBAL_CHANNEL, { name: GLOBAL_CHANNEL_NAME, description: GLOBAL_CHANNEL_DESCRIPTION }, { force: true, client })
    const prefix = await ensureSubscription(client, COMPANIES_SUBSCRIPTION_TARGET, "inject")
    return { status: "ok", message: `Canal global ${global === "created" ? "criado" : global === "restored" ? "restaurado" : "existente"}; prefixo ${COMPANIES_SUBSCRIPTION_TARGET} ${prefix.created ? "assinado" : "já assinado"}` }
}

async function ensureCompanyChannels(client: EngramindClient, renew: () => Promise<void>): Promise<StepResult> {
    const companies = await Company.find({}).select("nome").lean()
    const counts = { created: 0, restored: 0, exists: 0 }
    const failures: string[] = []
    for (const [index, company] of companies.entries()) {
        if (index > 0 && index % 20 === 0) await renew()
        const id = String(company._id)
        try {
            counts[await ensureChannel(companyChannel(id), { name: companyChannelName(companyDisplayName(company.nome)), description: `Instruções que o Agente Atendente segue na empresa ${companyDisplayName(company.nome)}.` }, { force: true, client })]++
        } catch (error) {
            failures.push(id)
            engramindLog.warn({ companyId: id, err: messageOf(error) }, "[engramind] canal da empresa não configurado")
        }
    }
    const message = `${companies.length - failures.length}/${companies.length} empresas com canal (${counts.created} criados, ${counts.restored} restaurados)`
    if (failures.length) return { status: "warn", message: `${message} · ${failures.length} sem canal: a primeira gravação tenta de novo` }
    return { status: "ok", message }
}

const tokenIdOf = (secret: string | null) => secret?.split(".")[1] ?? null
const sameScopes = (scopes: readonly string[]) => scopes.length === AGENT_TOKEN_SCOPES.length && AGENT_TOKEN_SCOPES.every((scope) => scopes.includes(scope))

async function listAgentTokens(client: EngramindClient, slug: string) {
    const tokens: Awaited<ReturnType<EngramindClient["tokens"]["list"]>>["tokens"] = []
    let cursor: string | null = null
    for (let page = 0; page < 10; page++) {
        const result: Awaited<ReturnType<EngramindClient["tokens"]["list"]>> = await client.tokens.list({ agent: slug, limit: 100, cursor })
        tokens.push(...result.tokens)
        cursor = result.next_cursor
        if (!cursor) break
    }
    return tokens
}

async function ensureAgentToken(client: EngramindClient, connection: EngramindConnection, actorId: string, agent: AgentDescriptor = SALES_AGENT): Promise<StepResult> {
    const storedId = tokenIdOf(agent.secretOf(connection))
    const tokens = await listAgentTokens(client, agent.slug)
    const current = storedId ? tokens.find((token) => token.id === storedId) : undefined
    const expired = current?.expires_at ? new Date(current.expires_at).getTime() <= Date.now() : false
    if (current && current.status === "active" && !expired && sameScopes(current.scopes)) {
        await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID }, { $set: { [agent.stateKey]: current.id } }, { upsert: true }).catch(() => undefined)
        return { status: "ok", message: "Token em uso" }
    }
    const state = await EngramindState.findById(ENGRAMIND_STATE_ID).select({ [agent.stateKey]: 1 }).lean()
    const previousId = (state?.[agent.stateKey] as string | null | undefined) ?? null
    const result = await client.tokens.issue({ kind: "agent", agent: agent.slug, scopes: [...AGENT_TOKEN_SCOPES], label: `zaturno-crm ${agent.identity}` })
    if (!result.secret) throw new Error(`O Engramind não devolveu o segredo do token de ${agent.slug}`)
    // Troca condicional: se outra execução emitiu um token depois da leitura, este é revogado (nunca fica órfão).
    const claimed = await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID, [agent.stateKey]: previousId }, { $set: { [agent.stateKey]: result.token.id } })
    if (claimed.matchedCount !== 1) {
        await client.tokens.revoke(result.token.id).catch((error: unknown) => engramindLog.warn({ err: messageOf(error) }, "[engramind] token concorrente do agente não revogado"))
        return { status: "warn", message: "Outra execução emitiu o token do agente ao mesmo tempo: o desta execução foi revogado" }
    }
    await writeEngramindSecrets({ [agent.secretKey]: result.secret }, actorId)
    if (current && current.status === "active") {
        await client.tokens.revoke(current.id).catch((error: unknown) => engramindLog.warn({ err: messageOf(error) }, "[engramind] token anterior do agente não revogado"))
    }
    await auditEngramind(actorId, "issue_token", AcaoAuditoria.CRIAR, { agente: agent.slug, token: result.token.id, anterior: current?.id ?? null, escopos: [...AGENT_TOKEN_SCOPES] })
    return { status: "ok", message: "Token emitido" }
}

async function ensureWebhook(client: EngramindClient, connection: EngramindConnection, actorId: string): Promise<StepResult> {
    if (!connection.publicAppUrl) return { status: "warn", message: "Sem URL pública do CRM (nem NEXT_PUBLIC_APP_URL): sem tempo real das memórias; o contexto continua sendo conferido a cada turno." }
    const url = webhookUrlOf(connection.publicAppUrl)
    const app = await client.apps.get(ENGRAMIND_APP)
    const state = await EngramindState.findById(ENGRAMIND_STATE_ID).select({ webhookPending: 1 }).lean()
    if (!state?.webhookPending && app.webhook?.url === url && app.webhook.secret.configured && connection.webhookSecret) return { status: "skipped", message: `Já registrado em ${url}` }
    const secret = randomBytes(48).toString("base64url")
    // Marcador antes de mexer: se o registro remoto ou a gravação local falhar no meio, a próxima execução
    // não pula o passo (o segredo do Engramind e o local podem estar diferentes).
    await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID }, { $set: { webhookPending: true } }, { upsert: true })
    await client.apps.updateWebhook(ENGRAMIND_APP, { url, secret })
    await writeEngramindSecrets({ webhookSecret: secret }, actorId)
    await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID }, { $set: { webhookPending: false } })
    await auditEngramind(actorId, "update_app_webhook", AcaoAuditoria.ATUALIZAR, { url })
    return { status: "ok", message: `Registrado em ${url}` }
}

const running = globalThis as typeof globalThis & { __engramindBootstrap?: Promise<BootstrapDto> | null }

/**
 * Roda a configuração automática. Uma por vez em todas as instâncias: no processo, uma chamada
 * concorrente espera a que está rodando; entre instâncias, a trava `engramind_state.bootstrapLease`
 * (2 min, renovada a cada passo) faz a segunda execução desistir sem tocar no Engramind.
 */
export function runBootstrap(actorId: string): Promise<BootstrapDto> {
    if (running.__engramindBootstrap) return running.__engramindBootstrap
    const job = execute(actorId).finally(() => {
        running.__engramindBootstrap = null
    })
    running.__engramindBootstrap = job
    return job
}

export const BOOTSTRAP_LEASE_MS = 2 * 60_000
export const BOOTSTRAP_BUSY_MESSAGE = "Outra configuração automática está em andamento (em outra instância do CRM). Tente de novo em instantes."

async function acquireLease(owner: string): Promise<boolean> {
    await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID }, { $setOnInsert: { bootstrapLease: null } }, { upsert: true })
    const now = new Date()
    const result = await EngramindState.updateOne(
        { _id: ENGRAMIND_STATE_ID, $or: [{ bootstrapLease: null }, { "bootstrapLease.until": { $lt: now } }] },
        { $set: { bootstrapLease: { owner, until: new Date(now.getTime() + BOOTSTRAP_LEASE_MS) } } },
    )
    return result.matchedCount === 1
}

async function renewLease(owner: string): Promise<void> {
    await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID, "bootstrapLease.owner": owner }, { $set: { "bootstrapLease.until": new Date(Date.now() + BOOTSTRAP_LEASE_MS) } })
}

/** Solta a trava só se ela ainda for desta execução. */
async function releaseLease(owner: string): Promise<void> {
    await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID, "bootstrapLease.owner": owner }, { $set: { bootstrapLease: null } }).catch((error: unknown) => engramindLog.warn({ err: messageOf(error) }, "[engramind] trava da configuração automática não liberada"))
}

async function execute(actorId: string): Promise<BootstrapDto> {
    await dbConnect()
    const owner = randomUUID()
    if (!(await acquireLease(owner))) {
        engramindLog.info({ actorId }, "[engramind] configuração automática já em andamento em outra instância")
        const steps: BootstrapStepRecord[] = BOOTSTRAP_STEPS.map((step) => ({ ...step, status: "pending", message: "", at: new Date() }))
        steps[0] = { ...steps[0]!, status: "warn", message: BOOTSTRAP_BUSY_MESSAGE, at: new Date() }
        return toDto(steps, false)
    }
    try {
        return await executeLocked(actorId, () => renewLease(owner))
    } finally {
        await releaseLease(owner)
    }
}

async function executeLocked(actorId: string, renew: () => Promise<void>): Promise<BootstrapDto> {
    const connection = await engramindConnection()
    const steps: BootstrapStepRecord[] = BOOTSTRAP_STEPS.map((step) => ({ ...step, status: "pending", message: "", at: new Date() }))
    const save = async (ok: boolean) => {
        await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID }, { $set: { bootstrap: { ranAt: new Date(), ok, steps } } }, { upsert: true })
        await publishEngramind({ type: "bootstrap.updated" })
    }
    if (!connection) {
        steps[0] = { ...steps[0]!, status: "error", message: "Configure a URL base do Engramind e o token do app antes", at: new Date() }
        await save(false)
        return toDto(steps, false)
    }
    const client = clientFor(connection.baseUrl, connection.appToken)
    const work: Record<StepId, () => Promise<StepResult>> = {
        whoami: async () => {
            await assertAppToken(client)
            return { status: "ok", message: `Token de app do app ${ENGRAMIND_APP}` }
        },
        agent: () => ensureAgent(client),
        subscriptions: () => ensureBaseSubscriptions(client),
        companies: () => ensureCompanyChannels(client, renew),
        token: () => ensureAgentToken(client, connection, actorId),
        "assistant-agent": () => ensureAgent(client, ASSISTANT_AGENT),
        "assistant-subscriptions": () => ensureAssistantSubscriptions(client),
        "assistant-token": () => ensureAgentToken(client, connection, actorId, ASSISTANT_AGENT),
        "garimpeiro-agent": () => ensureAgent(client, GARIMPEIRO_AGENT),
        "garimpeiro-subscriptions": () => ensureGarimpeiroSubscriptions(client),
        "garimpeiro-token": () => ensureAgentToken(client, connection, actorId, GARIMPEIRO_AGENT),
        webhook: () => ensureWebhook(client, connection, actorId),
    }
    let ok = true
    for (let index = 0; index < steps.length; index++) {
        const step = steps[index]!
        try {
            const result = await work[step.id as StepId]()
            steps[index] = { ...step, ...result, at: new Date() }
            engramindLog.info({ step: step.id, status: result.status }, `[engramind] configuração automática: ${step.label}`)
        } catch (error) {
            ok = false
            const message = engramindCodeOf(error) === "AUTH_INVALID" ? "O Engramind recusou o token do app (ENGRAMIND_AUTH_INVALID): emita outro no Opex e reconfigure a integração." : messageOf(error)
            steps[index] = { ...step, status: "error", message, at: new Date() }
            engramindLog.warn({ step: step.id, err: message }, `[engramind] configuração automática parou em: ${step.label}`)
            await auditEngramind(actorId, `bootstrap.${step.id}`, AcaoAuditoria.EXECUTAR, { status: "error", mensagem: message })
            break
        }
        await auditEngramind(actorId, `bootstrap.${step.id}`, AcaoAuditoria.EXECUTAR, { status: steps[index]!.status, mensagem: steps[index]!.message })
        await save(false)
        await renew()
    }
    const finalOk = ok && steps.every((step) => step.status !== "error" && step.status !== "pending")
    await save(finalOk)
    return toDto(steps, finalOk)
}

function toDto(steps: readonly BootstrapStepRecord[], ok: boolean): BootstrapDto {
    return { ok, ranAt: new Date().toISOString(), steps: steps.map((step): BootstrapStepDto => ({ id: step.id, label: step.label, status: step.status, message: step.message, at: new Date(step.at).toISOString() })) }
}
