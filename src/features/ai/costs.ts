import { z } from "zod"
import { refineUsageRange, usageRangeFields } from "@/features/integrations/usage-range"
import { formatBrl, formatUsd } from "@/features/ai-billing/money"
import { aiUsageFeatureLabel } from "./usage"

/**
 * Custo por agente de IA (ZC-63) — módulo PURO, usado pela tela, pela rota, pela agregação e pela ferramenta MCP.
 * Agrupa os usos (`ai_usage_logs.feature`) por agente; o JEV conta na feature que fez a chamada.
 */

export const AI_COST_AGENT_IDS = ["atendente", "assistente", "garimpeiro", "classificador", "resumo", "transcricao", "outros"] as const
export type AiCostAgentId = (typeof AI_COST_AGENT_IDS)[number]

export const AI_COST_AGENT_LABELS: Record<AiCostAgentId, string> = {
    atendente: "Agente Atendente",
    assistente: "Agente Assistente",
    garimpeiro: "Agente Garimpeiro",
    classificador: "Agente Classificador",
    resumo: "Resumo",
    transcricao: "Transcrição",
    outros: "Outros usos",
}

/** Usos de cada agente. Feature fora da lista vai para "Outros usos". */
export const AI_COST_AGENT_FEATURES: Record<Exclude<AiCostAgentId, "outros">, readonly string[]> = {
    atendente: ["sales-agent", "knowledge-reading"],
    assistente: ["assistant", "assistant-title"],
    garimpeiro: ["garimpeiro"],
    classificador: ["classificador", "classificador-explanation", "classificador-weights", "classificador-affinities"],
    resumo: ["summary"],
    transcricao: ["transcription"],
}

const KNOWN_FEATURES = Object.values(AI_COST_AGENT_FEATURES).flat()

export function aiCostAgentOf(feature: string | null | undefined): AiCostAgentId {
    for (const [agent, features] of Object.entries(AI_COST_AGENT_FEATURES) as [Exclude<AiCostAgentId, "outros">, readonly string[]][]) if (feature && features.includes(feature)) return agent
    return "outros"
}

/** `$match` dos usos de um agente (sem agente = todos). */
export function aiCostAgentMatch(agent: AiCostAgentId | undefined): Record<string, unknown> {
    if (!agent) return {}
    if (agent === "outros") return { feature: { $nin: KNOWN_FEATURES } }
    return { feature: { $in: [...AI_COST_AGENT_FEATURES[agent]] } }
}

export function isAiCostAgentId(value: string): value is AiCostAgentId {
    return (AI_COST_AGENT_IDS as readonly string[]).includes(value)
}

/** Valor do filtro de empresa para as chamadas sem `companyId` (assistente fora de empresa, rotinas globais). */
export const AI_COSTS_NO_COMPANY = "none"

/** Empresa do filtro: id (24 hex) ou `none` (sem empresa). */
export const aiCostsCompanySchema = z.union([z.literal(AI_COSTS_NO_COMPANY), z.string().regex(/^[a-f0-9]{24}$/i, "Empresa inválida")], { error: "Empresa inválida" })

/**
 * Forma do `$match` da empresa: sem empresa = todas, `none` = só as chamadas sem `companyId`, id = a empresa
 * (`toId` converte o id para o tipo do banco, no servidor).
 */
export function aiCostCompanyMatch<T>(company: string | undefined, toId: (id: string) => T): Record<string, unknown> {
    if (!company) return {}
    if (company === AI_COSTS_NO_COMPANY) return { companyId: null }
    return { companyId: toId(company) }
}

/** Filtros do painel (período compartilhado com as abas Consumo + agente + empresa). */
export const aiCostsQuerySchema = z
    .object({
        ...usageRangeFields,
        agent: z.enum(AI_COST_AGENT_IDS, { error: "Agente inválido" }).optional(),
        company: aiCostsCompanySchema.optional(),
    })
    .superRefine(refineUsageRange)
export type AiCostsQuery = z.infer<typeof aiCostsQuerySchema>

/** Chave da consulta do painel (o plano de uma chave e o consumo também a invalidam). */
export const AI_COSTS_QUERY_KEY = ["ai", "costs"] as const

/** Custo somado: desconhecido é `null` (nunca zero) e o total fica "Parcial" quando falta algum valor. */
export interface AiCostTotalsDto {
    listUsd: number | null
    listBrl: number | null
    effectiveUsd: number | null
    effectiveBrl: number | null
    savingsUsd: number | null
    savingsBrl: number | null
    /** Alguma chamada sem custo de tabela ou sem custo efetivo conhecido. */
    partial: boolean
    /** Algum valor em R$ desconhecido (sem cotação PTAX). */
    brlPartial: boolean
    /** Modelos sem preço (`provedor/modelo`). */
    missingPrices: string[]
    /** Algum valor estimado (histórico sem a separação do cache). */
    estimated: boolean
    notices: string[]
}

/** Valor em US$ e R$ (desconhecido = `null`). */
export interface MoneyPairDto {
    usd: number | null
    brl: number | null
}

export interface AiCostRowDto extends AiCostTotalsDto {
    key: string
    label: string
    requests: number
    failedRequests: number
}

export interface AiCostAgentDto extends AiCostRowDto {
    key: AiCostAgentId
    /** Médias do custo efetivo e de tabela. */
    perCall: { list: MoneyPairDto; effective: MoneyPairDto }
    perCalendarDay: { list: MoneyPairDto; effective: MoneyPairDto }
    perActiveDay: { list: MoneyPairDto; effective: MoneyPairDto }
    activeDays: number
}

export interface AiCostDayDto {
    /** `AAAA-MM-DD` (Brasília). */
    date: string
    listUsd: number | null
    effectiveUsd: number | null
    listBrl: number | null
    effectiveBrl: number | null
    partial: boolean
}

export interface AiCostSummaryDto {
    total: AiCostAgentDto
    agents: AiCostAgentDto[]
    days: AiCostDayDto[]
    calendarDays: number
    breakdown: { providers: AiCostRowDto[]; models: AiCostRowDto[]; plans: AiCostRowDto[]; companies: AiCostRowDto[] }
    /**
     * Opções do filtro de empresa: as empresas com uso no período e agente (ignorando o próprio filtro de empresa),
     * em ordem alfabética, com "Sem empresa" (`none`) por último quando houver; a empresa filtrada sempre entra.
     */
    companyOptions: AiCostCompanyOptionDto[]
}

export interface AiCostCompanyOptionDto {
    value: string
    label: string
}

/** Média de um valor por um divisor (desconhecido ou divisor zero = `null`). */
export function averageOf(value: number | null, divisor: number): number | null {
    return value === null || divisor <= 0 ? null : Math.round((value / divisor) * 1e6) / 1e6
}

/** "US$ 1,23 · R$ 6,15"; sem cotação, "US$ 1,23 · R$ indisponível"; desconhecido, "—". */
export function formatCostPair(usd: number | null | undefined, brl: number | null | undefined): string {
    if (typeof usd !== "number") return "—"
    return `${formatUsd(usd)} · ${typeof brl === "number" ? formatBrl(brl) : "R$ indisponível"}`
}

/** Rótulo do uso no painel (o mesmo da aba Consumo). */
export const aiCostFeatureLabel = aiUsageFeatureLabel
