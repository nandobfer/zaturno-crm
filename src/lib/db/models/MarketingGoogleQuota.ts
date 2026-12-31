import mongoose, { Schema, type Model } from "mongoose"

/** Chamadas do aplicativo à Data Manager API por janela (`marketing_google_quotas`, ZC-98): a cota é do projeto no Google Cloud, de todas as empresas. */
export interface IMarketingGoogleQuota {
    /** Operação e janela, ex.: `envio:minuto:2026-12-31T12:00`. */
    _id: string
    total: number
    expiraEm: Date
}

const quotaSchema = new Schema<IMarketingGoogleQuota>({ _id: { type: String, required: true }, total: { type: Number, default: 0 }, expiraEm: { type: Date, required: true } }, { collection: "marketing_google_quotas" })
quotaSchema.index({ expiraEm: 1 }, { expireAfterSeconds: 0 })

export const MarketingGoogleQuota: Model<IMarketingGoogleQuota> =
    (mongoose.models.MarketingGoogleQuota as Model<IMarketingGoogleQuota>) || mongoose.model<IMarketingGoogleQuota>("MarketingGoogleQuota", quotaSchema)
