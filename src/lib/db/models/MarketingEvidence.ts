import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"

/**
 * Evidência técnica de uma interação (`marketing_evidence`, ZC-93): identificador do clique, id da origem e referências
 * da conta e do número, num só bloco cifrado. Nunca sai em resposta, log, auditoria ou ferramenta.
 */
export interface IMarketingEvidence {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    interactionId: Types.ObjectId
    contactId: Types.ObjectId | null
    consentId: Types.ObjectId
    dados: EncryptedSecret
    ocorridaEm: Date
    politicaVersao: number
    venceEm: Date
}

const evidenceSchema = new Schema<IMarketingEvidence>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        interactionId: { type: Schema.Types.ObjectId, ref: "MarketingInteraction", required: true },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", default: null },
        consentId: { type: Schema.Types.ObjectId, ref: "MarketingConsent", required: true },
        dados: { type: Schema.Types.Mixed, required: true },
        ocorridaEm: { type: Date, required: true },
        politicaVersao: { type: Number, required: true },
        venceEm: { type: Date, required: true },
    },
    { collection: "marketing_evidence" },
)
evidenceSchema.index({ companyId: 1, interactionId: 1 }, { unique: true })
evidenceSchema.index({ companyId: 1, contactId: 1 })
evidenceSchema.index({ companyId: 1, consentId: 1 })
evidenceSchema.index({ venceEm: 1 })

export const MarketingEvidence: Model<IMarketingEvidence> =
    (mongoose.models.MarketingEvidence as Model<IMarketingEvidence>) || mongoose.model<IMarketingEvidence>("MarketingEvidence", evidenceSchema)
