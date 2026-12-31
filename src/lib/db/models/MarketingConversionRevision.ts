import mongoose, { Schema, type Model, type Types } from "mongoose"
import { EXTERNAL_ADJUSTMENTS, REVISION_KINDS, REVISION_REASONS, type ExternalAdjustment, type RevisionKind, type RevisionReason } from "@/features/marketing/conversions/constants"
import { conversionEventRefSchema, type IConversionEventRef } from "./MarketingConversion"

/** Histórico comercial de uma ocorrência (`marketing_conversion_revisions`, ZC-95): nada é sobrescrito. Vence com a ocorrência. */
export interface IMarketingConversionRevision {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    conversionId: Types.ObjectId
    numero: number
    tipo: RevisionKind
    motivo: RevisionReason
    eventos: IConversionEventRef[]
    quoteId: Types.ObjectId | null
    valor: number | null
    moeda: string | null
    ajusteExterno: ExternalAdjustment
    ocorridaEm: Date
    registradaEm: Date
}

const revisionSchema = new Schema<IMarketingConversionRevision>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conversionId: { type: Schema.Types.ObjectId, ref: "MarketingConversion", required: true },
        numero: { type: Number, required: true },
        tipo: { type: String, enum: REVISION_KINDS, required: true },
        motivo: { type: String, enum: REVISION_REASONS, required: true },
        eventos: { type: [conversionEventRefSchema], default: [] },
        quoteId: { type: Schema.Types.ObjectId, ref: "Quote", default: null },
        valor: { type: Number, default: null },
        moeda: { type: String, default: null },
        ajusteExterno: { type: String, enum: EXTERNAL_ADJUSTMENTS, required: true },
        ocorridaEm: { type: Date, required: true },
        registradaEm: { type: Date, required: true },
    },
    { collection: "marketing_conversion_revisions" },
)
revisionSchema.index({ companyId: 1, conversionId: 1, numero: 1 }, { unique: true })

export const MarketingConversionRevision: Model<IMarketingConversionRevision> =
    (mongoose.models.MarketingConversionRevision as Model<IMarketingConversionRevision>) || mongoose.model<IMarketingConversionRevision>("MarketingConversionRevision", revisionSchema)
