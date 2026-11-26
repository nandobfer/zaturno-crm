import { engramindCodeOf, type EngramindClient } from "@engramind/client/server"
import { AGENT_SLUG, ASSISTANT_AGENT_SLUG, GARIMPEIRO_AGENT_SLUG, agentOfChannel } from "../constants"
import { engramindAppClient } from "./client"
import { notConfigured } from "./errors"
import { engramindLog, messageOf } from "./shared"

/**
 * Canais do Agente Vendedor no Engramind (ZC-2). O token de app não tem `create_channel`: o canal nasce
 * quando o agente assina o alvo exato (`inject`, o mesmo modo do prefixo `zaturno/empresas/*`). O canal
 * da empresa nasce na configuração automática (empresas existentes) ou na primeira gravação; o do contato,
 * na primeira memória do contato (`withChannel`: `404 CHANNEL_NOT_FOUND` → garante o canal e repete uma vez).
 */

export type SubscriptionMode = "inject" | "search" | "manage"

/** Assinatura idempotente: repetida igual é reaproveitada; com outro modo, é atualizada. */
export async function ensureSubscription(client: EngramindClient, target: string, mode: SubscriptionMode, agent: string = AGENT_SLUG): Promise<{ created: boolean; channelCreated: boolean }> {
    try {
        const result = (await client.subscriptions.create({ agent, target, mode })) as { created?: boolean; channel_created?: boolean }
        return { created: result.created !== false, channelCreated: result.channel_created === true }
    } catch (error) {
        if (engramindCodeOf(error) !== "SUBSCRIPTION_EXISTS") throw error
        const details = (error as { details?: { existing?: { id?: string } } }).details
        let id = details?.existing?.id
        if (!id) {
            const { subscriptions } = await client.subscriptions.list({ agent, limit: 200 })
            id = subscriptions.find((item) => item.target === target)?.id
        }
        if (!id) throw error
        await client.subscriptions.update(id, { mode, access: null, priority: null })
        return { created: false, channelCreated: false }
    }
}

/** Nome gravado com um ObjectId (versões antigas caíam no id quando faltava o nome): é renomeado (ZC-36). */
const HAS_OBJECT_ID = /[a-f0-9]{24}/i

async function rename(client: EngramindClient, slug: string, name: string, description: string | null): Promise<void> {
    await client.call("PATCH", `/v1/channels/${encodeURIComponent(slug)}`, { body: { name, description } }).catch((error: unknown) => {
        engramindLog.warn({ channel: slug, err: messageOf(error) }, "[engramind] nome do canal não atualizado")
    })
}

/** Canal que o app criou ao assinar: nome pt-BR e restaurado se estiver arquivado; nome com id é corrigido. */
export async function tidyChannel(client: EngramindClient, slug: string, name: string, description: string | null, channelCreated: boolean): Promise<"created" | "restored" | "exists"> {
    if (channelCreated) {
        await rename(client, slug, name, description)
        return "created"
    }
    const channel = await client.channels.get(slug)
    if (HAS_OBJECT_ID.test(channel.name ?? "") && !HAS_OBJECT_ID.test(name)) await rename(client, slug, name, description)
    if (channel.archived_at) {
        await client.channels.restore(slug)
        return "restored"
    }
    return "exists"
}

const ensured = globalThis as typeof globalThis & { __engramindChannels?: Set<string> }
const done = () => (ensured.__engramindChannels ??= new Set())

export interface ChannelLabel {
    name: string
    description: string | null
}

/** Garante o canal (assinatura exata `inject` do agente + nome). Idempotente, com memo por processo. */
export async function ensureChannel(slug: string, label: ChannelLabel, options: { force?: boolean; client?: EngramindClient } = {}): Promise<"created" | "restored" | "exists"> {
    const owner = agentOfChannel(slug)
    if (!owner) throw new Error(`Canal fora da rede do Agente Atendente: ${slug}`)
    if (!options.force && done().has(slug)) return "exists"
    const client = options.client ?? (await engramindAppClient())
    if (!client) throw notConfigured()
    const { channelCreated } = await ensureSubscription(client, slug, "inject", owner === "assistente" ? ASSISTANT_AGENT_SLUG : owner === "garimpeiro" ? GARIMPEIRO_AGENT_SLUG : AGENT_SLUG)
    const result = await tidyChannel(client, slug, label.name, label.description, channelCreated)
    done().add(slug)
    return result
}

/**
 * Executa uma gravação no canal; se o canal ainda não existe (`CHANNEL_NOT_FOUND`) ou o agente ainda não
 * o alcança (`CHANNEL_NOT_SUBSCRIBED`), garante o canal e repete uma vez.
 */
export async function withChannel<T>(slug: string, label: () => Promise<ChannelLabel>, write: () => Promise<T>): Promise<T> {
    try {
        return await write()
    } catch (error) {
        const code = engramindCodeOf(error)
        if (code !== "CHANNEL_NOT_FOUND" && code !== "CHANNEL_NOT_SUBSCRIBED") throw error
        done().delete(slug)
        await ensureChannel(slug, await label(), { force: true })
        return write()
    }
}

/** Testes: esquece os canais já garantidos neste processo. */
export function resetEnsuredChannelsForTests(): void {
    ensured.__engramindChannels = new Set()
}
