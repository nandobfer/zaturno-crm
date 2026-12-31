import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"

/**
 * Sinais do visitante num envio de formulário (`marketing_web_conversion_evidence`, ZC-99): página, navegador, cookies da
 * Meta e a chave comum com o Pixel, sempre cifrados. Existem só com o compartilhamento autorizado naquele envio, mesmo
 * sem visita publicitária, e seguem o prazo das evidências.
 */
export interface IMarketingWebConversionEvidence {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    submissaoId: Types.ObjectId
    siteId: Types.ObjectId
    contactId: Types.ObjectId
    consentId: Types.ObjectId
    dados: EncryptedSecret
    ocorridaEm: Date
    politicaVersao: number
    venceEm: Date
}

const evidenceSchema = new Schema<IMarketingWebConversionEvidence>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        submissaoId: { type: Schema.Types.ObjectId, ref: "MarketingSubmission", required: true },
        siteId: { type: Schema.Types.ObjectId, ref: "MarketingSite", required: true },
        contactId: { type: Schema.Types.ObjectId, ref: "Contact", required: true },
        consentId: { type: Schema.Types.ObjectId, ref: "MarketingConsent", required: true },
        dados: { type: Schema.Types.Mixed, required: true },
        ocorridaEm: { type: Date, required: true },
        politicaVersao: { type: Number, required: true },
        venceEm: { type: Date, required: true },
    },
    { collection: "marketing_web_conversion_evidence" },
)
evidenceSchema.index({ companyId: 1, submissaoId: 1 }, { unique: true })
evidenceSchema.index({ companyId: 1, contactId: 1 })
evidenceSchema.index({ companyId: 1, consentId: 1 })
evidenceSchema.index({ venceEm: 1 })

export const MarketingWebConversionEvidence: Model<IMarketingWebConversionEvidence> =
    (mongoose.models.MarketingWebConversionEvidence as Model<IMarketingWebConversionEvidence>) || mongoose.model<IMarketingWebConversionEvidence>("MarketingWebConversionEvidence", evidenceSchema)
