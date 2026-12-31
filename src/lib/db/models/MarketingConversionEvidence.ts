import mongoose, { Schema, type Model, type Types } from "mongoose"
import { EVIDENCE_CHANNELS, type EvidenceChannel } from "@/features/marketing/conversions/destinations/meta-whatsapp/constants"

/**
 * Comprovação do canal de uma conversão (`marketing_conversion_evidence`, ZC-100): quem declarou onde o resultado
 * aconteceu e, no WhatsApp, a mensagem e a interação com o anúncio, só por referência. Vale para uma revisão. Segue o
 * prazo das evidências.
 */
export interface IMarketingConversionEvidence {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    conversionId: Types.ObjectId
    revisao: number
    canal: EvidenceChannel
    contactId: Types.ObjectId | null
    conversationId: Types.ObjectId | null
    messageId: Types.ObjectId | null
    interactionId: Types.ObjectId | null
    confirmadaPor: string
    confirmadaEm: Date
    /** Instante do fato: o marco do prazo. */
    ocorridaEm: Date
    politicaVersao: number
    venceEm: Date
}

const evidenceSchema = new Schema<IMarketingConversionEvidence>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conversionId: { type: Schema.Types.ObjectId, ref: "MarketingConversion", required: true },
        revisao: { type: Number, required: true },
        canal: { type: String, enum: EVIDENCE_CHANNELS, required: true },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", default: null },
        messageId: { type: Schema.Types.ObjectId, ref: "Message", default: null },
        interactionId: { type: Schema.Types.ObjectId, ref: "MarketingInteraction", default: null },
        confirmadaPor: { type: String, required: true },
        confirmadaEm: { type: Date, required: true },
        ocorridaEm: { type: Date, required: true },
        politicaVersao: { type: Number, required: true },
        venceEm: { type: Date, required: true },
    },
    { collection: "marketing_conversion_evidence" },
)
evidenceSchema.index({ companyId: 1, conversionId: 1, revisao: 1 }, { unique: true })
evidenceSchema.index({ venceEm: 1 })

export const MarketingConversionEvidence: Model<IMarketingConversionEvidence> =
    (mongoose.models.MarketingConversionEvidence as Model<IMarketingConversionEvidence>) || mongoose.model<IMarketingConversionEvidence>("MarketingConversionEvidence", evidenceSchema)
