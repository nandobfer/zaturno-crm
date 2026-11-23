import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"

/**
 * Tela Carteiras e movimentação da carteira (issue #88): transferência em lote, cobertura temporária,
 * devolução ao Bolsão por falta de contato e pedidos de cliente pelo vendedor.
 */

/** Padrão da Devolução ao Bolsão (Configurações › Carteira): ligada, 90 dias, aviso 15 dias antes. */
export const RETURN_DEFAULTS = { ativa: true, diasSemContato: 90, diasAviso: 15 } as const
export const RETURN_DAYS_MAX = 3650

/** Padrão do Prazo para vender cliente do Bolsão (issue #245): ligado, 15 dias, aviso 3 dias antes. */
export const SALE_TRIAL_DEFAULTS = { ativo: true, dias: 15, diasAviso: 3 } as const
export const SALE_TRIAL_DAYS_MAX = 365

/** Clientes por requisição na transferência e na atribuição (a tela manda a seleção em blocos). */
export const PORTFOLIO_BATCH_MAX = 200
/** Teto da seleção "todos do filtro" e da prévia. */
export const PORTFOLIO_SELECTION_MAX = 20_000

export const MOTIVO_MIN = 10
export const MOTIVO_MAX = 500

/** Abas da tela Carteiras, cada uma no caminho (`/{empresa}/carteiras/coberturas`, ZC-27); Bolsão só com "Ver o Bolsão". */
export const PORTFOLIOS_SCREEN_TABS = [
    { id: "clientes", label: "Clientes" },
    { id: "coberturas", label: "Coberturas" },
    { id: "pendencias", label: "Pendências" },
    { id: "bolsao", label: "Bolsão", permissoes: ["conversations.bolsao"] },
] as const satisfies readonly ScreenTab[]
export const PORTFOLIOS_TABS = PORTFOLIOS_SCREEN_TABS.map((tab) => tab.id)
export type PortfoliosTab = (typeof PORTFOLIOS_SCREEN_TABS)[number]["id"]

export const COVERAGE_SITUATIONS = ["agendada", "ativa", "encerrada"] as const
export type CoverageSituation = (typeof COVERAGE_SITUATIONS)[number]
export const COVERAGE_SITUATION_LABELS: Record<CoverageSituation, string> = { agendada: "Agendada", ativa: "Ativa", encerrada: "Encerrada" }

export const REQUEST_TYPES = ["cliente", "mais_clientes"] as const
export type PortfolioRequestType = (typeof REQUEST_TYPES)[number]

export const REQUEST_STATUSES = ["aguardando", "aprovado", "recusado", "atendido"] as const
export type PortfolioRequestStatus = (typeof REQUEST_STATUSES)[number]

/** Rótulo do status: "Aguardando aprovação" no pedido de cliente, "Aguardando" no de mais clientes. */
export function requestStatusLabel(tipo: PortfolioRequestType, status: PortfolioRequestStatus): string {
    switch (status) {
        case "aguardando":
            return tipo === "cliente" ? "Aguardando aprovação" : "Aguardando"
        case "aprovado":
            return "Aprovado"
        case "recusado":
            return "Recusado"
        case "atendido":
            return "Atendido"
    }
}

/** Tempo real: carteira mudou (canal da filial), pedido decidido e aviso de devolução (canal pessoal). */
export const PORTFOLIOS_EVENT = "portfolio-changed"
export const PORTFOLIO_REQUEST_EVENT = "portfolio-request-updated"
export const PORTFOLIO_RETURN_WARNING_EVENT = "portfolio-return-warning"
