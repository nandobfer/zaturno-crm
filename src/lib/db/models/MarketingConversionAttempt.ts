import mongoose, { Schema, type Model, type Types } from "mongoose"
import { DELIVERY_STATUSES, type DeliveryStatus } from "@/features/marketing/conversions/constants"
import { SEND_REASONS, type SendReason } from "@/features/marketing/conversions/destinations/meta-whatsapp/constants"

/** Tentativa de um processamento (`marketing_conversion_attempts`, ZC-95): evidência técnica, sem conteúdo nem erro bruto. */
export interface IMarketingConversionAttempt {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    conversionId: Types.ObjectId
    deliveryId: Types.ObjectId
    revisao: number
    numero: number
    resultado: DeliveryStatus
    /** Categoria fixa da falha externa; nunca o texto da plataforma. */
    motivo: SendReason | null
    em: Date
    politicaVersao: number
    venceEm: Date
}

const attemptSchema = new Schema<IMarketingConversionAttempt>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conversionId: { type: Schema.Types.ObjectId, ref: "MarketingConversion", required: true },
        deliveryId: { type: Schema.Types.ObjectId, ref: "MarketingConversionDelivery", required: true },
        revisao: { type: Number, required: true },
        numero: { type: Number, required: true },
        resultado: { type: String, enum: DELIVERY_STATUSES, required: true },
        motivo: { type: String, enum: [...SEND_REASONS, null], default: null },
        em: { type: Date, required: true },
        politicaVersao: { type: Number, required: true },
        venceEm: { type: Date, required: true },
    },
    { collection: "marketing_conversion_attempts" },
)
attemptSchema.index({ companyId: 1, deliveryId: 1, numero: 1 }, { unique: true })
attemptSchema.index({ companyId: 1, conversionId: 1 })
attemptSchema.index({ venceEm: 1 })

export const MarketingConversionAttempt: Model<IMarketingConversionAttempt> =
    (mongoose.models.MarketingConversionAttempt as Model<IMarketingConversionAttempt>) || mongoose.model<IMarketingConversionAttempt>("MarketingConversionAttempt", attemptSchema)
