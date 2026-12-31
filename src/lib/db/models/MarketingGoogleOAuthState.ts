import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"

/** Autorização em andamento (`marketing_google_oauth_states`, ZC-98): uso único, presa à empresa, à pessoa e à sessão. */
export interface IMarketingGoogleOAuthState {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    slug: string
    userId: string
    sessao: string
    /** Impressão do `state` enviado ao Google. */
    hash: string
    verificador: EncryptedSecret
    /** Reconexão; `null` = conexão nova. */
    conexaoId: Types.ObjectId | null
    expiraEm: Date
}

const stateSchema = new Schema<IMarketingGoogleOAuthState>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        slug: { type: String, required: true },
        userId: { type: String, required: true },
        sessao: { type: String, required: true },
        hash: { type: String, required: true },
        verificador: { type: Schema.Types.Mixed, required: true },
        conexaoId: { type: Schema.Types.ObjectId, ref: "MarketingGoogleConnection", default: null },
        expiraEm: { type: Date, required: true },
    },
    { collection: "marketing_google_oauth_states" },
)
stateSchema.index({ hash: 1 }, { unique: true })
stateSchema.index({ expiraEm: 1 }, { expireAfterSeconds: 0 })

export const MarketingGoogleOAuthState: Model<IMarketingGoogleOAuthState> =
    (mongoose.models.MarketingGoogleOAuthState as Model<IMarketingGoogleOAuthState>) || mongoose.model<IMarketingGoogleOAuthState>("MarketingGoogleOAuthState", stateSchema)
