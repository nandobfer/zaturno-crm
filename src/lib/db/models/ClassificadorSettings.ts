import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Configuração do Agente Classificador da empresa (`classificador_settings`, um documento por empresa).
 * Nasce desligado. `execucao` trava a classificação (uma por vez) e mostra "A base está sendo
 * reclassificada". `sugestaoIa` guarda a proposta de pesos e cortes até alguém salvar.
 */
export interface IClassificadorClass {
    _id: Types.ObjectId
    nome: string
    cor: string
    notaMin: number
}

export interface IClassificadorSettings {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    ativo: boolean
    ativadoEm: Date | null
    janelaMeses: number
    pesos: Record<string, number>
    /** O que a Variedade conta: `familias` (padrão) ou `produtos`. */
    variedadeBase: "familias" | "produtos"
    classes: IClassificadorClass[]
    recompra: { periodoMeses: number; tolerancia: number }
    sugestaoIa: { pesos: Record<string, number>; notasMinimas: number[]; justificativa: string; em: Date } | null
    execucao: { status: "ociosa" | "rodando"; pendente: boolean; iniciadaEm: Date | null; concluidaEm: Date | null; falha: string | null }
    classificadoEm: Date | null
    primeiraClassificacaoEm: Date | null
    updatedBy: string | null
    updatedAt: Date | null
}

const classSchema = new Schema<IClassificadorClass>({
    nome: { type: String, required: true, trim: true },
    cor: { type: String, required: true },
    notaMin: { type: Number, required: true },
})

const settingsSchema = new Schema<IClassificadorSettings>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        ativo: { type: Boolean, default: false },
        ativadoEm: { type: Date, default: null },
        janelaMeses: { type: Number, default: 12 },
        pesos: { type: Schema.Types.Mixed, default: null },
        variedadeBase: { type: String, enum: ["familias", "produtos"], default: "familias" },
        classes: { type: [classSchema], default: undefined },
        recompra: { type: Schema.Types.Mixed, default: null },
        sugestaoIa: { type: Schema.Types.Mixed, default: null },
        execucao: {
            status: { type: String, enum: ["ociosa", "rodando"], default: "ociosa" },
            pendente: { type: Boolean, default: false },
            iniciadaEm: { type: Date, default: null },
            concluidaEm: { type: Date, default: null },
            falha: { type: String, default: null },
        },
        classificadoEm: { type: Date, default: null },
        primeiraClassificacaoEm: { type: Date, default: null },
        updatedBy: { type: String, default: null },
        updatedAt: { type: Date, default: null },
    },
    { collection: "classificador_settings" },
)

settingsSchema.index({ companyId: 1 }, { unique: true })
settingsSchema.index({ ativo: 1 })

export const ClassificadorSettings: Model<IClassificadorSettings> =
    (mongoose.models.ClassificadorSettings as Model<IClassificadorSettings>) || mongoose.model<IClassificadorSettings>("ClassificadorSettings", settingsSchema)
