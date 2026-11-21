import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { EMPTY_RECIPIENT_SEND } from "@/features/campaigns/dispatch/send-state"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Destinatários gravados com `envio: null` (ou sem o campo) ganham o estado inicial do envio: o
 * motor de disparo grava `envio.*` com `$set`, que o Mongo recusa dentro de `null`. Idempotente.
 */
export async function backfillRecipientSendState(filter: Record<string, unknown> = {}): Promise<number> {
    const result = await CampaignRecipient.collection.updateMany({ ...filter, envio: null }, { $set: { envio: { ...EMPTY_RECIPIENT_SEND } } })
    return result.modifiedCount
}

export const campaignRecipientSendStateMigration: Migration = {
    name: "campaign-recipient-send-state",
    async run() {
        try {
            const updated = await backfillRecipientSendState()
            if (updated) logger.info({ updated }, "[migration] Estado de envio criado nos destinatários de campanha")
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao criar o estado de envio dos destinatários de campanha")
        }
    },
}
