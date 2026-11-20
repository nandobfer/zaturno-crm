/** Estoque por filial (issue #116) — constantes de domínio (módulo PURO). */

/** Situação do saldo de um produto numa filial. `sem_informacao` = a fonte não trouxe o produto na filial. */
export const STOCK_STATUSES = ["disponivel", "baixo", "sem_estoque", "sem_informacao"] as const
export type StockStatus = (typeof STOCK_STATUSES)[number]

/** Situações que o filtro "Estoque" das listas aceita (as que vêm de um saldo informado). */
export const STOCK_FILTER_STATUSES = ["disponivel", "baixo", "sem_estoque"] as const
export type StockFilterStatus = (typeof STOCK_FILTER_STATUSES)[number]

export const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
    disponivel: "Disponível",
    baixo: "Estoque baixo",
    sem_estoque: "Sem estoque",
    sem_informacao: "Sem informação",
}

/** Sem atualização há mais que isso = Desatualizado (vale junto com a situação). */
export const STALE_HOURS = 24
export const STALE_LABEL = "Desatualizado"

/** Evento de tempo real (canal da empresa): saldos gravados pela fonte. Payload: `{ origem }`. */
export const STOCK_EVENT = "stock-updated"

export const STOCK_PATH = "/estoque"

/** Selos do item da cotação (aviso, não bloqueia). */
export const QUOTE_STOCK_FLAGS = { insuficiente: "Insuficiente", sem_estoque: "Sem estoque" } as const
export type QuoteStockFlag = keyof typeof QUOTE_STOCK_FLAGS

/** Resposta do agente (sem quantidade): o que ele pode afirmar na filial do cliente. */
export const AGENT_STOCK_ANSWERS = ["disponivel", "sem_estoque", "indeterminado"] as const
export type AgentStockAnswer = (typeof AGENT_STOCK_ANSWERS)[number]
