import mongoose, { Schema, type Model } from "mongoose"

/**
 * Situação do último evento recebido no webhook da Meta (`meta_webhook_state`, documento único
 * `global`). Gravado pelo webhook, sem auditoria; exibido no cartão Webhook da integração Meta.
 * `last*` = último evento AUTÊNTICO (assinatura válida); recusas por assinatura ficam à parte
 * (`lastInvalidSignatureAt`/`invalidSignatureCount`) para não mascarar o último evento legítimo.
 */

export const META_WEBHOOK_OUTCOMES = ["processado", "descartado", "assinatura_invalida", "erro"] as const
export type MetaWebhookOutcome = (typeof META_WEBHOOK_OUTCOMES)[number]

export interface IMetaWebhookState {
    _id: string
    lastEventAt: Date | null
    lastOutcome: MetaWebhookOutcome | null
    lastDetail: string | null
    lastProcessedAt: Date | null
    lastInvalidSignatureAt: Date | null
    invalidSignatureCount: number
}

const metaWebhookStateSchema = new Schema<IMetaWebhookState>(
    {
        _id: { type: String, default: "global" },
        lastEventAt: { type: Date, default: null },
        lastOutcome: { type: String, enum: META_WEBHOOK_OUTCOMES, default: null },
        lastDetail: { type: String, default: null },
        lastProcessedAt: { type: Date, default: null },
        lastInvalidSignatureAt: { type: Date, default: null },
        invalidSignatureCount: { type: Number, default: 0 },
    },
    { collection: "meta_webhook_state" },
)

export const MetaWebhookState: Model<IMetaWebhookState> =
    (mongoose.models.MetaWebhookState as Model<IMetaWebhookState>) || mongoose.model<IMetaWebhookState>("MetaWebhookState", metaWebhookStateSchema)
