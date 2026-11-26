import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Configuração do Agente Garimpeiro da empresa (`garimpeiro_settings`, um documento por empresa, ZC-50). Nasce
 * desligada. Critérios na ordem definida pela pessoa (sem teto); `usadoEm` marca o critério que já pontuou uma
 * empresa (só esse não pode ser excluído). `versao` protege a edição concorrente.
 */
export interface IGarimpeiroCriterion {
    _id: Types.ObjectId
    nome: string
    descricao: string
    peso: number
    arquivado: boolean
    usadoEm: Date | null
}

export interface IGarimpeiroSettings {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    ativo: boolean
    ativadoEm: Date | null
    criterios: IGarimpeiroCriterion[]
    pontuacaoMinima: number | null
    colunaDestino: string | null
    responsavelId: Types.ObjectId | null
    desqualificacao: { acao: "perdido" | "mover" | "manter"; coluna: string | null }
    /** Última execução iniciada (ordem da fila: as mais antigas primeiro). */
    ultimaExecucaoEm: Date | null
    versao: number
    updatedBy: string | null
    updatedAt: Date | null
}

const criterionSchema = new Schema<IGarimpeiroCriterion>({
    nome: { type: String, required: true, trim: true },
    descricao: { type: String, default: "", trim: true },
    peso: { type: Number, required: true },
    arquivado: { type: Boolean, default: false },
    usadoEm: { type: Date, default: null },
})

const settingsSchema = new Schema<IGarimpeiroSettings>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        ativo: { type: Boolean, default: false },
        ativadoEm: { type: Date, default: null },
        criterios: { type: [criterionSchema], default: [] },
        pontuacaoMinima: { type: Number, default: null },
        colunaDestino: { type: String, default: null },
        responsavelId: { type: Schema.Types.ObjectId, ref: "User", default: null },
        desqualificacao: {
            acao: { type: String, enum: ["perdido", "mover", "manter"], default: "perdido" },
            coluna: { type: String, default: null },
        },
        ultimaExecucaoEm: { type: Date, default: null },
        versao: { type: Number, default: 0 },
        updatedBy: { type: String, default: null },
        updatedAt: { type: Date, default: null },
    },
    { collection: "garimpeiro_settings" },
)

settingsSchema.index({ companyId: 1 }, { unique: true })
settingsSchema.index({ ativo: 1, ultimaExecucaoEm: 1 })

export const GarimpeiroSettings: Model<IGarimpeiroSettings> =
    (mongoose.models.GarimpeiroSettings as Model<IGarimpeiroSettings>) || mongoose.model<IGarimpeiroSettings>("GarimpeiroSettings", settingsSchema)
