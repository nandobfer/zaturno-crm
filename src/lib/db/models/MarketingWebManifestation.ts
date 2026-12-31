import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Manifestação feita no site (`marketing_web_manifestations`, ZC-94), só pelo identificador opaco do comprovante. Nasce
 * ao ser usada ou revogada: a gravação da origem e a revogação escrevem no mesmo documento e nunca passam uma pela outra.
 */
export interface IMarketingWebManifestation {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    manifestacaoId: string
    revogadaEm: Date | null
    usos: number
    /** Manifestações de outros endereços do site cuja origem esta recebeu por travessia (ZC-97). */
    travessias?: string[]
    /** Participou de uma travessia da ZC-94, que não gravava com quem: deduzido dos usos, uma vez, na migração da ZC-97. */
    travessiaAnterior?: boolean
    expiraEm: Date
}

const manifestationSchema = new Schema<IMarketingWebManifestation>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        manifestacaoId: { type: String, required: true },
        revogadaEm: { type: Date, default: null },
        usos: { type: Number, default: 0 },
        travessias: { type: [String], default: undefined },
        travessiaAnterior: { type: Boolean },
        expiraEm: { type: Date, required: true },
    },
    { collection: "marketing_web_manifestations" },
)
manifestationSchema.index({ companyId: 1, manifestacaoId: 1 }, { unique: true })
manifestationSchema.index({ expiraEm: 1 }, { expireAfterSeconds: 0 })

export const MarketingWebManifestation: Model<IMarketingWebManifestation> =
    (mongoose.models.MarketingWebManifestation as Model<IMarketingWebManifestation>) || mongoose.model<IMarketingWebManifestation>("MarketingWebManifestation", manifestationSchema)
