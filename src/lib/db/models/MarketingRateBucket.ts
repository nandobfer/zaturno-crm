import mongoose, { Schema, type Model, type Types } from "mongoose"

/** Contador por minuto das rotas públicas dos sites (`marketing_rate_buckets`, ZC-94). A origem do tráfego entra só como impressão. */
export interface IMarketingRateBucket {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    chave: string
    janela: Date
    total: number
}

const bucketSchema = new Schema<IMarketingRateBucket>(
    { companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true }, chave: { type: String, required: true }, janela: { type: Date, required: true }, total: { type: Number, default: 0 } },
    { collection: "marketing_rate_buckets" },
)
bucketSchema.index({ companyId: 1, chave: 1, janela: 1 }, { unique: true })
bucketSchema.index({ janela: 1 }, { expireAfterSeconds: 10 * 60 })

export const MarketingRateBucket: Model<IMarketingRateBucket> =
    (mongoose.models.MarketingRateBucket as Model<IMarketingRateBucket>) || mongoose.model<IMarketingRateBucket>("MarketingRateBucket", bucketSchema)
