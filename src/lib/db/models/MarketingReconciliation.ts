import mongoose, { Schema, type Model, type Types } from "mongoose"
import type { Slice } from "@/features/marketing/reconciliation/rules"
export interface Run {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    semana: Date
    corte: Date
    inicio: Date
    fim: Date | null
    estado: "pendente" | "executando" | "completa" | "parcial" | "interrompida" | "erro"
    motivo: string | null
    cursor: Types.ObjectId | null
    token: string | null
    ate: Date | null
    leads: number
    vendas: number
    resultados: Slice[]
    versao: number
    configuracao: number
    fuso: string
    politicaVersao: number
    venceEm: Date
}
const schema = new Schema<Run>(
    {
        companyId: { type: Schema.Types.ObjectId, required: true },
        semana: { type: Date, required: true },
        inicio: Date,
        fim: Date,
        corte: Date,
        estado: String,
        motivo: String,
        cursor: Schema.Types.ObjectId,
        token: String,
        ate: Date,
        leads: Number,
        vendas: Number,
        resultados: [Schema.Types.Mixed],
        versao: Number,
        configuracao: Number,
        fuso: String,
        politicaVersao: Number,
        venceEm: Date,
    },
    { collection: "marketing_reconciliations", minimize: false },
)
schema.index({ companyId: 1, semana: 1 }, { unique: true })
schema.index({ companyId: 1, estado: 1, ate: 1 })
schema.index({ companyId: 1, venceEm: 1 })
export const MarketingReconciliation: Model<Run> = mongoose.models.MarketingReconciliation || mongoose.model<Run>("MarketingReconciliation", schema)
