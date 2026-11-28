import type { EngramindClient } from "@engramind/client/server"
import {
    agentStep,
    agentTokenStep,
    appTokenStep,
    ensureAgentChannel,
    ensureSubscription,
    runEngramindBootstrap,
    webhookStep,
    BOOTSTRAP_BUSY_MESSAGE,
    BOOTSTRAP_LEASE_MS,
    type BootstrapStepDef,
    type BootstrapStepResult,
    type EngramindAgentDescriptor,
    type EngramindStateStore,
} from "@nandobfer/integracoes/engramind/server"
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
import type { BootstrapDto } from "../types"
import { companyDisplayName } from "../display/channel-labels"
import { clientFor, engramindConnection } from "./client"
import { tidyChannel } from "./channels"
import { ENGRAMIND_STATE_ID, EngramindState } from "./models"
import { engramindLog, messageOf } from "./shared"

/**
 * Configuração automática da rede dos agentes do CRM no Engramind (idempotente; "Repetir configuração automática"),
 * pelo motor do módulo `@nandobfer/integracoes/engramind` (ZC-71: trava entre instâncias, auditoria e log de cada
 * passo, troca condicional do token e o webhook). Aqui ficam só os passos do CRM, todos com o token de app:
 * 1. `whoami` (exige `kind: app` do app `zaturno`);
 * 2. o agente `zaturno/agente-vendedor` (existente é reaproveitado, desativado é reativado);
 * 3. o canal global `zaturno/vendedor/global`, criado pela assinatura exata `inject`, e o prefixo
 *    `zaturno/empresas/*` (`inject`);
 * 4. os canais das empresas existentes (`zaturno/empresas/<companyId>`, assinatura exata `inject`);
 * 5. o token `agent` `read+write+delete`, cifrado na integração (reemitido quando falta, foi revogado, expirou ou tem
 *    outros escopos; o anterior é revogado);
 * 6–11. o mesmo para o Agente Assistente (ZC-20) e o Agente Garimpeiro (ZC-50), nas redes próprias;
 * 12. o webhook `<URL pública>/api/engramind/webhook` com segredo novo (pulado se já está igual).
 */

export { BOOTSTRAP_BUSY_MESSAGE, BOOTSTRAP_LEASE_MS }

const SALES_AGENT: EngramindAgentDescriptor = {
    identity: AGENT_IDENTITY,
    slug: AGENT_SLUG,
    name: async () => AGENT_NAME,
    description: AGENT_DESCRIPTION,
    secretKey: "agentToken",
    stateKey: "agentTokenId",
    scopes: AGENT_TOKEN_SCOPES,
    tokenLabel: `zaturno-crm ${AGENT_IDENTITY}`,
}

/** Nome de exibição configurado em Integrações › Inteligência artificial › Agente Assistente (o slug nunca muda). */
export async function assistantDisplayName(): Promise<string> {
    const { loadAiFeature } = await import("@/features/ai/server/settings")
    return (await loadAiFeature("assistant")).settings.displayName
}

const ASSISTANT_AGENT: EngramindAgentDescriptor = {
    identity: ASSISTANT_AGENT_IDENTITY,
    slug: ASSISTANT_AGENT_SLUG,
    name: assistantDisplayName,
    description: ASSISTANT_AGENT_DESCRIPTION,
    secretKey: "assistantAgentToken",
    stateKey: "assistantAgentTokenId",
    scopes: AGENT_TOKEN_SCOPES,
    tokenLabel: `zaturno-crm ${ASSISTANT_AGENT_IDENTITY}`,
}

/** Agente Garimpeiro (ZC-50): rede própria `zaturno/garimpeiro/*`, slug fixo. */
const GARIMPEIRO_AGENT: EngramindAgentDescriptor = {
    identity: GARIMPEIRO_AGENT_IDENTITY,
    slug: GARIMPEIRO_AGENT_SLUG,
    name: async () => GARIMPEIRO_AGENT_NAME,
    description: GARIMPEIRO_AGENT_DESCRIPTION,
    secretKey: "garimpeiroAgentToken",
    stateKey: "garimpeiroAgentTokenId",
    scopes: AGENT_TOKEN_SCOPES,
    tokenLabel: `zaturno-crm ${GARIMPEIRO_AGENT_IDENTITY}`,
}

const channelWord = (result: "created" | "restored" | "exists") => (result === "created" ? "criado" : result === "restored" ? "restaurado" : "existente")
const subscribedWord = (created: boolean) => (created ? "assinado" : "já assinado")

async function ensureBaseSubscriptions(client: EngramindClient): Promise<BootstrapStepResult> {
    const global = await ensureAgentChannel(client, AGENT_SLUG, GLOBAL_CHANNEL, { name: GLOBAL_CHANNEL_NAME, description: GLOBAL_CHANNEL_DESCRIPTION })
    const prefix = await ensureSubscription(client, COMPANIES_SUBSCRIPTION_TARGET, "inject", AGENT_SLUG)
    return { status: "ok", message: `Canal global ${channelWord(global)}; prefixo ${COMPANIES_SUBSCRIPTION_TARGET} ${subscribedWord(prefix.created)}` }
}

async function ensureCompanyChannels(client: EngramindClient, renew: () => Promise<void>): Promise<BootstrapStepResult> {
    await dbConnect()
    const companies = await Company.find({}).select("nome").lean()
    const counts = { created: 0, restored: 0, exists: 0 }
    const failures: string[] = []
    for (const [index, company] of companies.entries()) {
        if (index > 0 && index % 20 === 0) await renew()
        const id = String(company._id)
        const name = companyDisplayName(company.nome)
        try {
            const { channelCreated } = await ensureSubscription(client, companyChannel(id), "inject", AGENT_SLUG)
            counts[await tidyChannel(client, companyChannel(id), companyChannelName(name), `Instruções que o Agente Atendente segue na empresa ${name}.`, channelCreated)]++
        } catch (error) {
            failures.push(id)
            engramindLog.warn({ companyId: id, err: messageOf(error) }, "[engramind] canal da empresa não configurado")
        }
    }
    const message = `${companies.length - failures.length}/${companies.length} empresas com canal (${counts.created} criados, ${counts.restored} restaurados)`
    if (failures.length) return { status: "warn", message: `${message} · ${failures.length} sem canal: a primeira gravação tenta de novo` }
    return { status: "ok", message }
}

async function ensureAssistantSubscriptions(client: EngramindClient): Promise<BootstrapStepResult> {
    const global = await ensureAgentChannel(client, ASSISTANT_AGENT_SLUG, ASSISTANT_GLOBAL_CHANNEL, { name: assistantGlobalChannelName(await assistantDisplayName()), description: ASSISTANT_GLOBAL_CHANNEL_DESCRIPTION })
    const companies = await ensureSubscription(client, ASSISTANT_COMPANIES_SUBSCRIPTION_TARGET, "inject", ASSISTANT_AGENT_SLUG)
    const users = await ensureSubscription(client, ASSISTANT_USERS_SUBSCRIPTION_TARGET, "inject", ASSISTANT_AGENT_SLUG)
    return {
        status: "ok",
        message: `Canal global ${channelWord(global)}; prefixos ${ASSISTANT_COMPANIES_SUBSCRIPTION_TARGET} ${subscribedWord(companies.created)} e ${ASSISTANT_USERS_SUBSCRIPTION_TARGET} ${subscribedWord(users.created)}`,
    }
}

async function ensureGarimpeiroSubscriptions(client: EngramindClient): Promise<BootstrapStepResult> {
    const global = await ensureAgentChannel(client, GARIMPEIRO_AGENT_SLUG, GARIMPEIRO_GLOBAL_CHANNEL, { name: GARIMPEIRO_GLOBAL_CHANNEL_NAME, description: GARIMPEIRO_GLOBAL_CHANNEL_DESCRIPTION })
    const companies = await ensureSubscription(client, GARIMPEIRO_COMPANIES_SUBSCRIPTION_TARGET, "inject", GARIMPEIRO_AGENT_SLUG)
    return { status: "ok", message: `Canal global ${channelWord(global)}; prefixo ${GARIMPEIRO_COMPANIES_SUBSCRIPTION_TARGET} ${subscribedWord(companies.created)}` }
}

/** Passos da configuração automática do CRM, na ordem. */
export function engramindBootstrapSteps(): readonly BootstrapStepDef[] {
    return [
        appTokenStep(),
        agentStep("agent", AGENT_NAME, SALES_AGENT),
        { id: "subscriptions", label: "Canal global e assinaturas", run: ({ client }) => ensureBaseSubscriptions(client) },
        { id: "companies", label: "Canais das empresas", run: ({ client, renew }) => ensureCompanyChannels(client, renew) },
        agentTokenStep("token", "Token do agente", SALES_AGENT),
        agentStep("assistant-agent", "Agente Assistente", ASSISTANT_AGENT),
        { id: "assistant-subscriptions", label: "Canais e assinaturas do Agente Assistente", run: ({ client }) => ensureAssistantSubscriptions(client) },
        agentTokenStep("assistant-token", "Token do Agente Assistente", ASSISTANT_AGENT),
        agentStep("garimpeiro-agent", "Agente Garimpeiro", GARIMPEIRO_AGENT),
        { id: "garimpeiro-subscriptions", label: "Canais e assinaturas do Agente Garimpeiro", run: ({ client }) => ensureGarimpeiroSubscriptions(client) },
        agentTokenStep("garimpeiro-token", "Token do Agente Garimpeiro", GARIMPEIRO_AGENT),
        webhookStep("Sem URL pública do CRM (nem NEXT_PUBLIC_APP_URL): sem tempo real das memórias; o contexto continua sendo conferido a cada turno."),
    ]
}

/** Estado da integração em `engramind_state` (trava, último resultado, ids dos tokens e o marcador do webhook). */
export const engramindStateStore: EngramindStateStore = {
    async read() {
        await dbConnect()
        return EngramindState.findById(ENGRAMIND_STATE_ID).lean()
    },
    async acquireLease(owner, until) {
        await dbConnect()
        await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID }, { $setOnInsert: { bootstrapLease: null } }, { upsert: true })
        const result = await EngramindState.updateOne(
            { _id: ENGRAMIND_STATE_ID, $or: [{ bootstrapLease: null }, { "bootstrapLease.until": { $lt: new Date() } }] },
            { $set: { bootstrapLease: { owner, until } } },
        )
        return result.matchedCount === 1
    },
    async renewLease(owner, until) {
        await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID, "bootstrapLease.owner": owner }, { $set: { "bootstrapLease.until": until } })
    },
    async releaseLease(owner) {
        await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID, "bootstrapLease.owner": owner }, { $set: { bootstrapLease: null } })
    },
    async saveBootstrap(value) {
        await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID }, { $set: { bootstrap: value } }, { upsert: true })
    },
    async tokenId(stateKey) {
        const state = await EngramindState.findById(ENGRAMIND_STATE_ID).select({ [stateKey]: 1 }).lean()
        return ((state as Record<string, unknown> | null)?.[stateKey] as string | null | undefined) ?? null
    },
    async swapTokenId(stateKey, previous, next) {
        // Troca condicional: se outra execução emitiu um token depois da leitura, este é revogado (nunca fica órfão).
        const claimed = await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID, [stateKey]: previous }, { $set: { [stateKey]: next } })
        return claimed.matchedCount === 1
    },
    async setTokenId(stateKey, id) {
        await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID }, { $set: { [stateKey]: id } }, { upsert: true })
    },
    async setWebhookPending(pending) {
        await EngramindState.updateOne({ _id: ENGRAMIND_STATE_ID }, { $set: { webhookPending: pending } }, { upsert: true })
    },
}

/** Roda a configuração automática (uma por vez em todas as instâncias; ver o módulo). */
export async function runBootstrap(actorId: string): Promise<BootstrapDto> {
    await import("@/lib/integrations/runtime")
    return runEngramindBootstrap(actorId)
}

/** Renomeia o Agente Assistente no Engramind (nome de exibição configurado; o slug nunca muda). */
export async function syncAssistantAgentName(name: string): Promise<void> {
    const connection = await engramindConnection()
    if (!connection) return
    await clientFor(connection.baseUrl, connection.appToken).agents.update(ASSISTANT_AGENT_SLUG, { name })
}
