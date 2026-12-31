/**
 * Constantes do funil (sem Mongoose; usadas por modelo, API e telas). As etapas são as colunas do quadro de
 * cada empresa (`board.ts`, ZC-29): não há lista fixa de etapas, só as chaves de fábrica.
 */

/** Chave de uma coluna do quadro da empresa (etapa do lead). */
export type LeadStage = string

/** Chaves das colunas de fábrica (continuam válidas em toda empresa que não as excluiu). */
export const DEFAULT_STAGE_KEYS = ["prospeccao", "lead", "venda_quente", "convertido", "perdido", "opt_out"] as const
export type DefaultStageKey = (typeof DEFAULT_STAGE_KEYS)[number]

/** Evento de tempo real: a configuração do quadro (colunas, ordem ou automações) mudou. */
export const FUNNEL_COLUMNS_EVENT = "funnel-columns-updated"

/**
 * Filtro dos leads em andamento (fora dos desfechos Convertido, Perdido e Opt-out). As etapas são as
 * colunas de cada empresa (ZC-29), então o filtro usa `emAndamento`, gravado pelo modelo do Lead.
 */
export const OPEN_LEAD_FILTER = { emAndamento: true } as const

export const LEAD_EVENT_TYPES = ["criacao", "etapa", "responsavel", "interesse", "cotacao", "reabertura", "vinculo", "mescla", "desqualificacao"] as const
export type LeadEventType = (typeof LEAD_EVENT_TYPES)[number]

export const LEAD_EVENT_PATHS = ["arrastar", "card", "lote", "rodizio", "automatico", "importacao", "inbound", "manual", "vinculo", "campanha", "atendimento", "garimpeiro", "formulario", "meta_lead_ads"] as const
export type LeadEventPath = (typeof LEAD_EVENT_PATHS)[number]

/** Tamanho máximo da justificativa de movimento manual fora da automação. */
export const MOVE_JUSTIFICATION_MAX = 500

export const QUOTE_STATUSES = ["aberta", "aceita", "cancelada"] as const
export type QuoteStatus = (typeof QUOTE_STATUSES)[number]

export const LOST_REASONS = [
    "Preço acima do esperado",
    "Comprou de concorrente",
    "Sem necessidade no momento",
    "Sem retorno do cliente",
    "Outro",
] as const

/** Evento de tempo real das ações em lote (um por canal, só com a contagem). */
export const LEADS_BULK_EVENT = "leads-bulk-updated"

/** Frase do rodapé da cotação (MSG-054), no PDF e na prévia em tela. */
export const QUOTE_FOOTER = "Cotação para negociação. Valores sujeitos à confirmação na proposta."
