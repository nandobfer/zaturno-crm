import { createEngramindClient, type EngramindClient } from "@engramind/client/server"
import { encryptSecret, isSecretBoxConfigured } from "@/lib/crypto/secretBox"
import { dbConnect } from "@/lib/db"
import { Integration } from "@/lib/db/models/Integration"
import { getIntegration } from "@/lib/integrations/config"
import { integrationDebug } from "@/lib/integrations/debug"
import { invalidateStoredIntegrations } from "@/lib/integrations/store"
import { ENGRAMIND_USER_AGENT, LAZY_WAIT_MS, type EngramindAgentKind } from "../constants"
import { engramindLog, messageOf } from "./shared"

/**
 * Conexão do CRM com o Engramind (SOMENTE servidor). A configuração vem da integração `engramind`
 * (Administração › Integrações › Engramind), lida a cada chamada (nada lê integração no carregamento do
 * módulo). O token de app e o token do agente nunca saem do servidor nem vão para log, auditoria ou
 * resposta; a depuração registra só método, URL (sem texto do usuário), status e duração.
 */

const REQUEST_TIMEOUT_MS = 10_000

export interface EngramindConnection {
    baseUrl: string
    appToken: string
    /** Origem pública do CRM, para o webhook. */
    publicAppUrl: string | null
    webhookSecret: string | null
    agentToken: string | null
    /** Token do Agente Assistente (ZC-20), gravado só pela configuração automática. */
    assistantAgentToken: string | null
}

function publicOrigin(value: string | undefined): string | null {
    const raw = value?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim()
    if (!raw) return null
    try {
        return new URL(raw).origin
    } catch {
        return null
    }
}

/** Conexão configurada (URL base + token do app) ou `null`. */
export async function engramindConnection(): Promise<EngramindConnection | null> {
    const { values } = await getIntegration("engramind")
    const baseUrl = values.baseUrl?.trim().replace(/\/+$/, "")
    const appToken = values.appToken?.trim()
    if (!baseUrl || !appToken) return null
    return {
        baseUrl,
        appToken,
        publicAppUrl: publicOrigin(values.publicAppUrl),
        webhookSecret: values.webhookSecret?.trim() || null,
        agentToken: values.agentToken?.trim() || null,
        assistantAgentToken: values.assistantAgentToken?.trim() || null,
    }
}

export function webhookUrlOf(publicAppUrl: string): string {
    return `${publicAppUrl.replace(/\/+$/, "")}/api/engramind/webhook`
}

/** Cliente com um token (o de app ou o do agente), com a depuração da integração sem texto. */
export function clientFor(baseUrl: string, token: string): EngramindClient {
    const dbg = integrationDebug("engramind")
    return createEngramindClient({
        baseUrl,
        token,
        userAgent: ENGRAMIND_USER_AGENT,
        timeoutMs: REQUEST_TIMEOUT_MS,
        onDebug: (entry) => {
            const line = `${entry.method} ${entry.url} → ${entry.status ?? "falha"} em ${entry.durationMs} ms`
            if (entry.error || (entry.status ?? 500) >= 400) dbg.warn(line, entry.error ? { error: entry.error } : undefined)
            else dbg.response(line)
        },
    })
}

export async function engramindAppClient(): Promise<EngramindClient | null> {
    const connection = await engramindConnection()
    return connection ? clientFor(connection.baseUrl, connection.appToken) : null
}

/** Grava (cifrados) os segredos gravados só pela configuração automática. */
export async function writeEngramindSecrets(values: Record<string, string | null>, actorId: string): Promise<void> {
    if (!isSecretBoxConfigured()) throw new Error("INTEGRATIONS_ENCRYPTION_KEY ausente: os segredos do Engramind não podem ser gravados")
    await dbConnect()
    const set: Record<string, unknown> = { updatedBy: actorId, updatedAt: new Date() }
    for (const [key, value] of Object.entries(values)) set[`secretValues.${key}`] = value === null ? null : encryptSecret(value)
    await Integration.updateOne(
        { integrationId: "engramind" },
        { $set: set, $setOnInsert: { environment: "externo", debugMode: false, publicValues: {}, createdBy: actorId, createdAt: new Date() } },
        { upsert: true },
    )
    invalidateStoredIntegrations()
}

// ── Token do agente, com provisionamento sob demanda ────────────────────────

const LAZY_INTERVAL_MS = 5 * 60_000
const lazy = globalThis as typeof globalThis & { __engramindLazy?: { lastAt: number; inflight: Promise<void> | null; waitMs: number } }
const lazyState = () => (lazy.__engramindLazy ??= { lastAt: 0, inflight: null, waitMs: LAZY_WAIT_MS })

/**
 * Token do agente. Sem token gravado, dispara a configuração automática em segundo plano (no máximo uma
 * vez a cada 5 min) e espera até 3 s: com o Engramind lento, o turno segue sem o token.
 */
const tokenOf = (connection: EngramindConnection, agent: EngramindAgentKind) => (agent === "assistente" ? connection.assistantAgentToken : connection.agentToken)

export async function agentTarget(agent: EngramindAgentKind = "vendedor"): Promise<{ baseUrl: string; token: string } | null> {
    const connection = await engramindConnection()
    if (!connection) return null
    const token = tokenOf(connection, agent)
    if (token) return { baseUrl: connection.baseUrl, token }
    const state = lazyState()
    if (!state.inflight && Date.now() - state.lastAt >= LAZY_INTERVAL_MS) {
        state.lastAt = Date.now()
        state.inflight = import("./bootstrap")
            .then(({ runBootstrap }) => runBootstrap("system:engramind").then(() => undefined))
            .catch((error: unknown) => engramindLog.warn({ err: messageOf(error) }, "[engramind] provisionamento sob demanda falhou"))
            .finally(() => {
                state.inflight = null
            })
    }
    if (state.inflight) {
        let timer: ReturnType<typeof setTimeout> | undefined
        await Promise.race([state.inflight, new Promise<void>((resolve) => (timer = setTimeout(resolve, state.waitMs)))])
        clearTimeout(timer)
        const fresh = await engramindConnection()
        const freshToken = fresh ? tokenOf(fresh, agent) : null
        if (fresh && freshToken) return { baseUrl: fresh.baseUrl, token: freshToken }
    }
    return null
}

export async function engramindAgentClient(agent: EngramindAgentKind = "vendedor"): Promise<EngramindClient | null> {
    const target = await agentTarget(agent)
    return target ? clientFor(target.baseUrl, target.token) : null
}

/** Testes: zera o provisionamento sob demanda e ajusta a espera. */
export function resetEngramindLazyForTests(options: { waitMs?: number } = {}): void {
    lazy.__engramindLazy = { lastAt: 0, inflight: null, waitMs: options.waitMs ?? LAZY_WAIT_MS }
}
