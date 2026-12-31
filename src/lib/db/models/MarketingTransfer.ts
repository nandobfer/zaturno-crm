import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { EncryptedSecret } from "@/lib/crypto/secretBox"

/**
 * Origem a caminho de outro endereço autorizado do mesmo site (`marketing_transfers`, ZC-94). Na URL vai só o código
 * aleatório; aqui ficam a impressão dele e a origem cifrada, por poucos minutos e para uma única autorização do destino.
 */
export interface IMarketingTransfer {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    siteId: Types.ObjectId
    codigoHash: string
    destino: string
    manifestacaoId: string
    dados: EncryptedSecret
    /** Manifestação do destino que resgatou: só ela pode repetir, até confirmar que aplicou. */
    resgatadoPor: string | null
    expiraEm: Date
}

const transferSchema = new Schema<IMarketingTransfer>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        siteId: { type: Schema.Types.ObjectId, ref: "MarketingSite", required: true },
        codigoHash: { type: String, required: true },
        destino: { type: String, required: true },
        manifestacaoId: { type: String, required: true },
        dados: { type: Schema.Types.Mixed, required: true },
        resgatadoPor: { type: String, default: null },
        expiraEm: { type: Date, required: true },
    },
    { collection: "marketing_transfers" },
)
transferSchema.index({ companyId: 1, codigoHash: 1 }, { unique: true })
transferSchema.index({ companyId: 1, manifestacaoId: 1 })
transferSchema.index({ expiraEm: 1 }, { expireAfterSeconds: 0 })

export const MarketingTransfer: Model<IMarketingTransfer> = (mongoose.models.MarketingTransfer as Model<IMarketingTransfer>) || mongoose.model<IMarketingTransfer>("MarketingTransfer", transferSchema)
