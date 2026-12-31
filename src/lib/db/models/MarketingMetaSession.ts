import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"

/**
 * Autorização da Meta em andamento (`marketing_meta_sessions`, ZC-96), presa à empresa e à pessoa que a abriu. O código
 * da Meta só é aceito uma vez (`usadaEm`); as páginas liberadas ficam cifradas até a escolha e somem pelo TTL.
 */
export interface IMarketingMetaSession {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    userId: string
    usadaEm: Date | null
    /** `[{ id, nome, token }]` em JSON cifrado. */
    paginas: EncryptedSecret | null
    expiraEm: Date
}

const sessionSchema = new Schema<IMarketingMetaSession>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
        userId: { type: String, required: true },
        usadaEm: { type: Date, default: null },
        paginas: { type: Schema.Types.Mixed, default: null },
        expiraEm: { type: Date, required: true },
    },
    { collection: "marketing_meta_sessions" },
)
sessionSchema.index({ expiraEm: 1 }, { expireAfterSeconds: 0 })

export const MarketingMetaSession: Model<IMarketingMetaSession> =
    (mongoose.models.MarketingMetaSession as Model<IMarketingMetaSession>) || mongoose.model<IMarketingMetaSession>("MarketingMetaSession", sessionSchema)
