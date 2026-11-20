import mongoose, { Schema, type InferSchemaType, type Model, type Types } from "mongoose"

/**
 * Destinatário da campanha — gerado ao APROVAR, congelando o público (`campaign_recipients`). O
 * status só avança (enviado/falha, entregue/lida) pelo canal de envio (disparo pelo WhatsApp em
 * desenvolvimento); `cancelado` vem da conclusão antecipada ou do aborto e `excluido` do opt-out
 * durante o disparo.
 */
export const RECIPIENT_STATUSES = ["pendente", "enviado", "entregue", "lida", "falha", "cancelado", "excluido"] as const
export type RecipientStatus = (typeof RECIPIENT_STATUSES)[number]

const campaignRecipientSchema = new Schema(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        campaignId: { type: Schema.Types.ObjectId, ref: "Campaign", required: true },
        clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        responsavelId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        status: { type: String, enum: RECIPIENT_STATUSES, default: "pendente" },
        motivoExclusao: { type: String, default: null },
        outboundMessageId: { type: String, default: null },
        providerMessageId: { type: String, default: null },
        enviadoEm: { type: Date, default: null },
        falha: { type: Schema.Types.Mixed, default: null },
        respondeuEm: { type: Date, default: null },
        leadId: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
        messageId: { type: Schema.Types.ObjectId, ref: "Message", default: null },
        /**
         * Agente Garimpeiro congelado na APROVAÇÃO (issue #45): classe (nome e cor do momento), nota, motivo
         * da indicação (`null` = não indicado) e filial do cliente. Reclassificar a base depois não muda a
         * campanha nem o Resultado das indicações. `null` com o Garimpeiro desligado na aprovação.
         */
        garimpeiro: {
            type: new Schema(
                {
                    classeId: { type: Schema.Types.ObjectId, default: null },
                    classeNome: { type: String, default: null },
                    classeCor: { type: String, default: null },
                    nota: { type: Number, default: null },
                    motivo: { type: String, default: null },
                    filialId: { type: Schema.Types.ObjectId, default: null },
                },
                { _id: false },
            ),
            default: null,
        },
    },
    { collection: "campaign_recipients" },
)

campaignRecipientSchema.index({ companyId: 1, campaignId: 1, status: 1 })
campaignRecipientSchema.index({ companyId: 1, clientId: 1 })
campaignRecipientSchema.index({ companyId: 1, "garimpeiro.motivo": 1, campaignId: 1 })

export type ICampaignRecipient = InferSchemaType<typeof campaignRecipientSchema> & { _id: Types.ObjectId }

export const CampaignRecipient: Model<ICampaignRecipient> =
    (mongoose.models.CampaignRecipient as Model<ICampaignRecipient>) ||
    mongoose.model<ICampaignRecipient>("CampaignRecipient", campaignRecipientSchema)
