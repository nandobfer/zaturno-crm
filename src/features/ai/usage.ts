import { z } from "zod"
import { formatUsageCount, refineUsageRange, usageRangeFields, usageRangeQuery } from "@/features/integrations/usage-range"
import { AI_FEATURE_LABELS } from "./constants"
import { USAGE_KEY_PATTERN } from "./usage-key-filter"

/** Aba "Consumo" dos provedores de IA (módulo PURO, usado pela tela, pela rota e pela agregação). */

/** Período compartilhado com as demais abas Consumo das integrações + a chave de API (`usage-key-filter`). */
export const aiUsageQuerySchema = z
    .object({
        ...usageRangeFields,
        key: z.string().regex(USAGE_KEY_PATTERN, "Chave de API inválida").optional(),
    })
    .superRefine(refineUsageRange)
export type AiUsageQuery = z.infer<typeof aiUsageQuerySchema>

/** Métricas agregadas. `null` = nenhum registro informou a métrica (desconhecido não é zero). */
export interface AiUsageMetrics {
    requests: number
    failedRequests: number
    inputTokens: number | null
    outputTokens: number | null
    totalTokens: number | null
    costUsd: number | null
    /** Registros sem tokens totais / sem custo (totais parciais). */
    missingTokenRequests: number
    missingCostRequests: number
}

export interface AiUsageRow extends AiUsageMetrics {
    /** Uso de IA (`feature`) ou id da empresa (`null` = sem empresa). */
    key: string | null
    label: string
}

export interface AiUsageSummary {
    total: AiUsageMetrics
    /** Consumo por uso de IA, do que mais chamou para o que menos chamou. */
    features: AiUsageRow[]
    /** Consumo por empresa, do que mais chamou para o que menos chamou. */
    companies: AiUsageRow[]
}

/** Nome do uso de IA gravado em `ai_usage_logs.feature` (id desconhecido aparece como está). */
export function aiUsageFeatureLabel(feature: string | null): string {
    if (!feature) return "Desconhecido"
    return (AI_FEATURE_LABELS as Record<string, string>)[feature] ?? feature
}

/** Datas do calendário são locais; a API recebe instantes ISO, incluindo o dia final inteiro. */
export const aiUsageRangeQuery = usageRangeQuery

export const formatUsageCost = (value: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 4, maximumFractionDigits: 9 }).format(value)

export const formatUsageTokens = formatUsageCount
