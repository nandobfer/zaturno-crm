import { z } from "zod"
import { normalizeSearch } from "@/features/clients/utils/search"

/** Configurações dos dashboards — o mesmo schema na API e nos formulários da aba "Dashboards". */

export const MAX_VOLUME_INDICATORS = 6
export const DEFAULT_UNDELIVERED_HOURS = 24

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")

export const volumeIndicatorSchema = z.object({
    id: objectId.optional(),
    nome: z.string().trim().min(1, "Informe o nome do indicador").max(40, "Máximo de 40 caracteres"),
    unidade: z.string().trim().min(1, "Informe a unidade").max(20, "Máximo de 20 caracteres"),
    categorias: z
        .array(z.string().trim().min(1).max(60))
        .min(1, "Escolha ao menos uma categoria de produto")
        .max(50, "Escolha no máximo 50 categorias"),
    ativo: z.boolean(),
})
export type VolumeIndicatorInput = z.infer<typeof volumeIndicatorSchema>

export const undeliveredDeadlineSchema = z.object({
    prazoNaoEntregueHoras: z
        .number({ error: "Informe o prazo em horas" })
        .int("Use um número inteiro de horas")
        .min(1, "O prazo mínimo é de 1 hora")
        .max(168, "O prazo máximo é de 168 horas (7 dias)"),
})
export type UndeliveredDeadlineInput = z.infer<typeof undeliveredDeadlineSchema>

/** Aba "Agente Vendedor" do dashboard: qual regra de carteira vale para quem tem a carteira restrita. */
export const AGENT_PORTFOLIO_RULES = ["lead", "destino", "filial"] as const
export type AgentPortfolioRule = (typeof AGENT_PORTFOLIO_RULES)[number]
export const AGENT_PORTFOLIO_RULE_LABELS: Record<AgentPortfolioRule, { label: string; description: string }> = {
    lead: { label: "Responsável do lead", description: "Atendimentos de leads da própria carteira ou sem responsável, como no funil e nas outras abas." },
    destino: { label: "Destino da passagem", description: "Atendimentos passados à própria pessoa, ao Bolsão ou ainda não passados." },
    filial: { label: "Só a filial", description: "A carteira não se aplica: valem só as filiais do perfil." },
}

export const salesAgentDashboardSchema = z.object({
    carteira: z.enum(AGENT_PORTFOLIO_RULES, { error: "Escolha a regra da carteira" }),
})
export type SalesAgentDashboardInput = z.infer<typeof salesAgentDashboardSchema>
export const DEFAULT_SALES_AGENT_DASHBOARD: SalesAgentDashboardInput = { carteira: "lead" }

export const dashboardSettingsSchema = undeliveredDeadlineSchema.extend({
    /** Ausente = mantém o que está gravado. */
    agenteVendedor: salesAgentDashboardSchema.optional(),
    indicadoresVolume: z
        .array(volumeIndicatorSchema)
        .max(MAX_VOLUME_INDICATORS, `No máximo ${MAX_VOLUME_INDICATORS} indicadores de volume`)
        .superRefine((items, issue) => {
            const seen = new Set<string>()
            items.forEach((item, index) => {
                const key = normalizeSearch(item.nome)
                if (seen.has(key)) issue.addIssue({ code: "custom", path: [index, "nome"], message: "Já existe um indicador com este nome" })
                seen.add(key)
            })
        }),
})
export type DashboardSettingsInput = z.infer<typeof dashboardSettingsSchema>
