import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Motivo de desqualificação do Agente Garimpeiro (`garimpeiro_reasons`, ZC-50): a ÚNICA fonte que o agente consulta
 * para evitar empresas parecidas. Nasce com o texto da pessoa (origem `pessoa`); a redação do agente de texto troca o
 * texto (origem `agente`, guardando o original) ou mescla num motivo ativo de mesmo sentido (`mescladoEm` +
 * `mescladoNo`, fora das listas). `barradas` conta as empresas que o motivo barrou.
 */
export interface IGarimpeiroReason {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    texto: string
    textoOriginal: string | null
    origem: "agente" | "pessoa"
    autorId: string
    criadoEm: Date
    arquivado: boolean
    arquivadoEm: Date | null
    mescladoEm: Date | null
    mescladoNo: Types.ObjectId | null
    barradas: number
}

const reasonSchema = new Schema<IGarimpeiroReason>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        texto: { type: String, required: true, trim: true },
        textoOriginal: { type: String, default: null },
        origem: { type: String, enum: ["agente", "pessoa"], required: true },
        autorId: { type: String, required: true },
        criadoEm: { type: Date, default: Date.now },
        arquivado: { type: Boolean, default: false },
        arquivadoEm: { type: Date, default: null },
        mescladoEm: { type: Date, default: null },
        mescladoNo: { type: Schema.Types.ObjectId, default: null },
        barradas: { type: Number, default: 0 },
    },
    { collection: "garimpeiro_reasons" },
)

reasonSchema.index({ companyId: 1, arquivado: 1, criadoEm: -1 })

export const GarimpeiroReason: Model<IGarimpeiroReason> =
    (mongoose.models.GarimpeiroReason as Model<IGarimpeiroReason>) || mongoose.model<IGarimpeiroReason>("GarimpeiroReason", reasonSchema)
