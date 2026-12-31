/**
 * Publicação de eventos de empresa — SOMENTE SERVIDOR (depois de persistir e auditar). Payloads
 * mínimos (ids e o que mudou). Código de cliente deve importar os nomes de
 * `./channel-names`, nunca este módulo (ele puxa Mongoose via configuração das integrações).
 */

import { logger } from "@/lib/logger"
import { companyAllChannel, companyBranchChannel } from "./channel-names"

export {
    companyAllChannel,
    companyBranchChannel,
    companyConversationChannel,
    companyMarketingChannel,
    companyMarketingReceiptsChannel,
    integrationChannel,
    learningChannel,
    userChannel,
} from "./channel-names"

export interface CompanyEventInput {
    companyId: string
    /** Filial do registro; `null` publica só em `-all` (ex.: contato não identificado). */
    filialId: string | null
    event: string
    payload: Record<string, unknown>
    /** Canais extras (ex.: conversa aberta, usuário atribuído). */
    extraChannels?: string[]
}

/**
 * Publica em `-all` e, havendo filial, em `-branch-{filialId}`. Nunca lança: falha de tempo
 * real é logada e não desfaz a mutação já persistida. `false` = o envio falhou, para quem precisa repetir.
 */
export async function publishCompanyEvent(input: CompanyEventInput): Promise<boolean> {
    const channels = [companyAllChannel(input.companyId)]
    if (input.filialId) channels.push(companyBranchChannel(input.companyId, input.filialId))
    channels.push(...(input.extraChannels ?? []))
    return deliverToChannels(channels, input.event, input.payload, input.companyId)
}

export async function publishToChannels(
    channels: string[],
    event: string,
    payload: Record<string, unknown>,
    companyId?: string,
): Promise<void> {
    await deliverToChannels(channels, event, payload, companyId)
}

/** Sem canal ou sem o Pusher configurado não há o que entregar: conta como concluído. */
async function deliverToChannels(channels: string[], event: string, payload: Record<string, unknown>, companyId?: string): Promise<boolean> {
    if (channels.length === 0) return true
    try {
        const { isPusherServerConfigured, pusher } = await import("./server")
        if (!(await isPusherServerConfigured())) return true
        // O Pusher aceita até 100 canais por trigger.
        for (let i = 0; i < channels.length; i += 100) {
            await pusher.trigger(channels.slice(i, i + 100), event, payload)
        }
        return true
    } catch (error) {
        logger.warn({ err: error, companyId, event, channels }, "[pusher] Falha ao publicar evento")
        return false
    }
}
