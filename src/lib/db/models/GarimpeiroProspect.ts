import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Empresa já avaliada pelo Agente Garimpeiro (`garimpeiro_prospects`, ZC-50): uma por empresa e chave (domínio do site,
 * senão o nome normalizado). O agente consulta antes de avaliar e não repete uma candidata já processada.
 */
export interface IGarimpeiroProspect {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    chave: string
    nome: string
    site: string | null
    resultado: "entregue" | "descartada"
    motivo: string | null
    detalhe: string | null
    /** Motivo de desqualificação que barrou a candidata (ZC-66); ausente nos antigos = `null`. */
    motivoId?: Types.ObjectId | null
    runId: Types.ObjectId
    em: Date
}

const prospectSchema = new Schema<IGarimpeiroProspect>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        chave: { type: String, required: true },
        nome: { type: String, required: true },
        site: { type: String, default: null },
        resultado: { type: String, enum: ["entregue", "descartada"], required: true },
        motivo: { type: String, default: null },
        detalhe: { type: String, default: null },
        motivoId: { type: Schema.Types.ObjectId, default: null },
        runId: { type: Schema.Types.ObjectId, required: true },
        em: { type: Date, default: Date.now },
    },
    { collection: "garimpeiro_prospects" },
)

prospectSchema.index({ companyId: 1, chave: 1 }, { unique: true })
prospectSchema.index({ companyId: 1, em: -1 })

export const GarimpeiroProspect: Model<IGarimpeiroProspect> =
    (mongoose.models.GarimpeiroProspect as Model<IGarimpeiroProspect>) || mongoose.model<IGarimpeiroProspect>("GarimpeiroProspect", prospectSchema)
