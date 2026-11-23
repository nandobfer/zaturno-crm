import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"

/**
 * Minha carteira (issue #49): os clientes em que a pessoa é o vendedor, em ordem de prioridade.
 * Quem não tem a carteira restrita (gerente, supervisor, Diretoria) também vê "Da equipe".
 */

export const PORTFOLIO_VIEWS = ["minha", "equipe"] as const
export type PortfolioView = (typeof PORTFOLIO_VIEWS)[number]

export const PORTFOLIO_VIEW_LABELS: Record<PortfolioView, string> = { minha: "Minha", equipe: "Da equipe" }

export const PORTFOLIO_ORDERS = ["prioridade", "nome", "ultima_compra", "faturamento"] as const
export type PortfolioOrder = (typeof PORTFOLIO_ORDERS)[number]

export const PORTFOLIO_ORDER_LABELS: Record<PortfolioOrder, string> = {
    prioridade: "Prioridade",
    nome: "Nome",
    ultima_compra: "Última compra (mais antiga)",
    faturamento: "Faturamento em 12 meses",
}

// Ordem "Prioridade" (`portfolio-service`): os clientes com tarefa atrasada primeiro (#89, configurável);
// depois os Em risco e os demais pela Importância (Alta → Sem compra, #87) e, em cada trecho, a última
// compra mais antiga primeiro e, no empate, quem está há mais tempo sem contato (#88).

/** Abas da tela, cada uma no caminho (`/{empresa}/carteira/bolsao`, ZC-27); "Bolsão" só com "Ver o Bolsão". */
export const PORTFOLIO_SCREEN_TABS = [
    { id: "carteira", label: "Minha carteira" },
    { id: "bolsao", label: "Bolsão", permissoes: ["conversations.bolsao"] },
] as const satisfies readonly ScreenTab[]
export const PORTFOLIO_TABS = PORTFOLIO_SCREEN_TABS.map((tab) => tab.id)
export type PortfolioTab = (typeof PORTFOLIO_SCREEN_TABS)[number]["id"]

export const PORTFOLIO_PAGE_SIZE = 50

/** Filtro Alerta: tarefa atrasada (issue #89) e perto de voltar ao Bolsão (issue #88). */
export const PORTFOLIO_ALERTS = ["tarefa_atrasada", "visita_vencida", "perto_bolsao"] as const
export type PortfolioAlert = (typeof PORTFOLIO_ALERTS)[number]
export const PORTFOLIO_ALERT_LABELS: Record<PortfolioAlert, string> = { tarefa_atrasada: "Com tarefa atrasada", visita_vencida: "Visita vencida", perto_bolsao: "Perto de voltar ao Bolsão" }
