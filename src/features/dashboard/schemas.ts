import { z } from "zod"
import { HANDOFF_REASONS, SEGMENTS } from "@/features/sales-agent/constants"
import { PERIODS } from "./utils/period"

/** Filtros do dashboard (na URL; preservados ao trocar de aba — FR-062). */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")

export const dashboardQuerySchema = z.object({
    periodo: z.enum(PERIODS).default("30d"),
    de: z.coerce.date().optional(),
    ate: z.coerce.date().optional(),
    campanha: z.array(objectId).optional(),
    filial: z.array(objectId).optional(),
})
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")
const filterValue = z.union([objectId, z.literal("sem")])

/** Filtros de regional, filial e vendedor (relatório por campanha e clientes da campanha). */
export const campaignScopeFiltersSchema = z.object({
    regional: z.array(filterValue).max(200).optional(),
    filial: z.array(filterValue).max(500).optional(),
    vendedor: z.array(filterValue).max(500).optional(),
})

/** Aba "Por campanha": campanha, recorte de dias (Brasília, `YYYY-MM-DD`) e filtros. */
export const campaignReportQuerySchema = campaignScopeFiltersSchema.extend({
    campanhaId: objectId.optional(),
    de: day.optional(),
    ate: day.optional(),
})
export type CampaignReportQuery = z.infer<typeof campaignReportQuerySchema>

/** Filtros próprios da aba "Agente Vendedor" (somam-se aos do dashboard). */
export const AGENT_DESTINATIONS = ["vendedor", "bolsao"] as const
export const AGENT_QUOTE_FILTERS = ["com", "sem"] as const
export const AGENT_GROUPS = ["jogadas", "controle"] as const

export const salesAgentDashboardQuerySchema = dashboardQuerySchema.extend({
    motivo: z.enum(HANDOFF_REASONS).optional(),
    destino: z.enum(AGENT_DESTINATIONS).optional(),
    cotacao: z.enum(AGENT_QUOTE_FILTERS).optional(),
    segmento: z.enum(SEGMENTS).optional(),
    grupo: z.enum(AGENT_GROUPS).optional(),
})
export type SalesAgentDashboardQuery = z.infer<typeof salesAgentDashboardQuerySchema>

export const salesAgentSessionsQuerySchema = salesAgentDashboardQuerySchema.extend({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(50),
})
export type SalesAgentSessionsQuery = z.infer<typeof salesAgentSessionsQuerySchema>

export const DASHBOARD_TABS = ["meu-dia", "meus-resultados", "time", "resultados", "base", "campanhas", "por-campanha", "agente-vendedor"] as const
export type DashboardTab = (typeof DASHBOARD_TABS)[number]
