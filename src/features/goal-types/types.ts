import type { GoalMetric, GoalValueType } from "./constants"

export interface GoalTypeDto {
    id: string
    nome: string
    tipoValor: GoalValueType
    /** Métrica calculada pelo CRM (tipos padrão); `null` = personalizada (realizado informado à mão). */
    metrica: GoalMetric | null
    ativo: boolean
    padrao: boolean
}
