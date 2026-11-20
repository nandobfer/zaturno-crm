import mongoose, { Schema, type Model, type Types } from "mongoose"
import { auditPlugin } from "../plugins/audit.plugin"
import { GOAL_METRICS, GOAL_VALUE_TYPES, type GoalMetric, type GoalValueType } from "@/features/goal-types/constants"

/**
 * Tipo de meta das campanhas da empresa (`goal_types`, Configurações › Metas). Os três padrões
 * (financeira, conversão, acionamento) têm `metrica` e o realizado é calculado; os criados pela empresa
 * têm `metrica: null` e o realizado é informado à mão na campanha. Nome único por empresa (`chave`).
 */
export interface IGoalType {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    nome: string
    /** Nome normalizado (sem acento e caixa) para a unicidade. */
    chave: string
    tipoValor: GoalValueType
    metrica: GoalMetric | null
    ativo: boolean
    ordem: number
    createdAt?: Date
    updatedAt?: Date
}

const goalTypeSchema = new Schema<IGoalType>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        nome: { type: String, required: true, trim: true, maxlength: 60 },
        chave: { type: String, required: true },
        tipoValor: { type: String, enum: GOAL_VALUE_TYPES, required: true },
        metrica: { type: String, enum: [...GOAL_METRICS, null], default: null },
        ativo: { type: Boolean, default: true },
        ordem: { type: Number, default: 0 },
    },
    { collection: "goal_types" },
)

goalTypeSchema.plugin(auditPlugin)
goalTypeSchema.index({ companyId: 1, chave: 1 }, { unique: true })
goalTypeSchema.index({ companyId: 1, metrica: 1 })

export const GoalType: Model<IGoalType> = (mongoose.models.GoalType as Model<IGoalType>) || mongoose.model<IGoalType>("GoalType", goalTypeSchema)
