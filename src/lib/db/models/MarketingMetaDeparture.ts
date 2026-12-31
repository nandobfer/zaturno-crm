import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Chamada à Meta autorizada e ainda não terminada (`marketing_meta_departures`, ZC-100). Fica fora do envio lógico porque
 * a mescla e a eliminação podem apagá-lo com a chamada a caminho. Sai quando a chamada termina; `ate` cobre o processo que
 * parou. Só referências.
 */
export interface IMarketingMetaDeparture {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    conexaoId: Types.ObjectId
    /** Autorizações que cobrem o envio. */
    consentIds: Types.ObjectId[]
    token: string
    /** Pelo relógio do banco: depois disto a chamada não pode mais estar em curso. */
    ate: Date
}

const departureSchema = new Schema<IMarketingMetaDeparture>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        conexaoId: { type: Schema.Types.ObjectId, ref: "MarketingMetaWhatsAppConnection", required: true },
        consentIds: { type: [{ type: Schema.Types.ObjectId, ref: "MarketingConsent" }], required: true },
        token: { type: String, required: true },
        ate: { type: Date, required: true },
    },
    { collection: "marketing_meta_departures" },
)
departureSchema.index({ companyId: 1, token: 1 }, { unique: true })
departureSchema.index({ ate: 1 }, { expireAfterSeconds: 60 })

export const MarketingMetaDeparture: Model<IMarketingMetaDeparture> =
    (mongoose.models.MarketingMetaDeparture as Model<IMarketingMetaDeparture>) || mongoose.model<IMarketingMetaDeparture>("MarketingMetaDeparture", departureSchema)
