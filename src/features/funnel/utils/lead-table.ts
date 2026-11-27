import type { LeadStage } from "../constants"
import { DEFAULT_FUNNEL_BOARD, stageIndex, type FunnelBoardDto } from "../board"

/**
 * Regras puras da visão Lista do funil: faixas de "Dias parado", validade da
 * cotação, filtros só da lista e ordenação por coluna. Sem I/O; usadas no servidor e na tela.
 */

const DAY_MS = 24 * 60 * 60 * 1000

export const IDLE_BUCKETS = ["ate3", "4a7", "8a15", "16a30", "mais30"] as const
export type IdleBucket = (typeof IDLE_BUCKETS)[number]

export const IDLE_BUCKET_LABEL: Record<IdleBucket, string> = {
    ate3: "Até 3 dias",
    "4a7": "4 a 7",
    "8a15": "8 a 15",
    "16a30": "16 a 30",
    mais30: "Mais de 30 dias",
}

/** Dias inteiros de cada faixa (`null` = sem teto). */
const IDLE_BUCKET_DAYS: Record<IdleBucket, readonly [number, number | null]> = {
    ate3: [0, 3],
    "4a7": [4, 7],
    "8a15": [8, 15],
    "16a30": [16, 30],
    mais30: [31, null],
}

export const QUOTE_FILTERS = ["com", "sem", "vencendo", "vencida", "nao_fechada"] as const
export type QuoteFilter = (typeof QUOTE_FILTERS)[number]

export const QUOTE_FILTER_LABEL: Record<QuoteFilter, string> = {
    com: "Com cotação aberta",
    sem: "Sem cotação",
    vencendo: "Vencendo em até 3 dias",
    vencida: "Vencida",
    nao_fechada: "Não fechada",
}

export const WINDOW_FILTERS = ["aberta", "fechada"] as const
export type WindowFilter = (typeof WINDOW_FILTERS)[number]

export const WINDOW_FILTER_LABEL: Record<WindowFilter, string> = { aberta: "Aberta", fechada: "Fechada" }

export const TABLE_PAGE_SIZES = [25, 50, 100] as const
export type TablePageSize = (typeof TABLE_PAGE_SIZES)[number]
export const DEFAULT_TABLE_PAGE_SIZE: TablePageSize = 50

/** Tamanho de página válido mais próximo do pedido (empate fica com o menor): valor fora da lista não vira erro. */
export function snapTablePageSize(value: number): TablePageSize {
    return TABLE_PAGE_SIZES.reduce<TablePageSize>((best, size) => (Math.abs(size - value) < Math.abs(best - value) ? size : best), TABLE_PAGE_SIZES[0])
}

/** Teto de leads que a lista ordena e que uma ação em lote processa de uma vez. */
export const MAX_TABLE_LEADS = 10_000

/** "Vencendo": validade nos próximos 3 dias. */
export const QUOTE_EXPIRING_DAYS = 3

/** Dias na etapa atual sem movimentação (a partir da última mudança de etapa). */
export function idleDays(ultimaMovimentacaoEm: Date | string, now = new Date()): number {
    return Math.max(0, Math.floor((now.getTime() - new Date(ultimaMovimentacaoEm).getTime()) / DAY_MS))
}

/** Faixa de "Dias parado" como condição sobre `ultimaMovimentacaoEm` (mesma conta de `idleDays`). */
export function idleBucketRange(bucket: IdleBucket, now = new Date()): { $gt?: Date; $lte?: Date } {
    const [min, max] = IDLE_BUCKET_DAYS[bucket]
    const range: { $gt?: Date; $lte?: Date } = {}
    if (min > 0) range.$lte = new Date(now.getTime() - min * DAY_MS)
    if (max !== null) range.$gt = new Date(now.getTime() - (max + 1) * DAY_MS)
    return range
}

export type QuoteValiditySituation = "valida" | "vencendo" | "vencida"

export interface QuoteValidity {
    validaAte: Date | null
    /** De onde veio: prazo do último envio ou fim da oferta mais próxima. */
    origem: "envio" | "oferta" | null
    situacao: QuoteValiditySituation | null
}

/**
 * Validade da cotação aberta: o prazo do último envio; sem prazo, o fim da oferta mais próxima
 * entre os itens; sem nenhum dos dois, sem validade (não entra em "Vencendo" nem em "Vencida").
 */
export function quoteValidity(input: { envioValidaAte: Date | string | null | undefined; ofertaFim: Date | string | null | undefined }, now = new Date()): QuoteValidity {
    const origem = input.envioValidaAte ? "envio" : input.ofertaFim ? "oferta" : null
    const raw = input.envioValidaAte ?? input.ofertaFim ?? null
    if (!raw || !origem) return { validaAte: null, origem: null, situacao: null }
    const validaAte = new Date(raw)
    const time = validaAte.getTime()
    const situacao: QuoteValiditySituation = time < now.getTime() ? "vencida" : time <= now.getTime() + QUOTE_EXPIRING_DAYS * DAY_MS ? "vencendo" : "valida"
    return { validaAte, origem, situacao }
}

/** "Não fechada" é resolvida antes, no filtro do Mongo (`resolveTableLeads`): aqui não restringe. */
export function matchesQuoteFilter(filter: QuoteFilter, quote: { situacao: QuoteValiditySituation | null } | null): boolean {
    if (filter === "nao_fechada") return true
    if (filter === "com") return quote !== null
    if (filter === "sem") return quote === null
    return quote?.situacao === filter
}

/** Colunas fixas da lista (ordem de exibição). `acoes` não ordena e não é escolhível. */
export const TABLE_COLUMN_KEYS = [
    "cliente",
    "etapa",
    "responsavel",
    "filial",
    "interesse",
    "cotacao",
    "ultimaMovimentacao",
    "diasParado",
    "campanha",
    "ultimaMensagem",
    "janela",
    "cotacaoNaoFechada",
    "bolsaoMotivo",
    "bolsaoDesde",
] as const
export type FixedColumnKey = (typeof TABLE_COLUMN_KEYS)[number]

/** Coluna de campo personalizado do cliente: `campo:{chave}`. */
export type CustomColumnKey = `campo:${string}`
export type TableColumnKey = FixedColumnKey | CustomColumnKey

export const CUSTOM_COLUMN_PREFIX = "campo:"
export const isCustomColumn = (key: string): key is CustomColumnKey => key.startsWith(CUSTOM_COLUMN_PREFIX) && key.length > CUSTOM_COLUMN_PREFIX.length
export const customColumnKey = (chave: string): CustomColumnKey => `campo:${chave}`

/** Sempre visíveis. */
export const REQUIRED_COLUMNS: readonly FixedColumnKey[] = ["cliente", "etapa"]
/** Bolsão: depende da #50 ("Em desenvolvimento" até lá). */
export const IN_DEVELOPMENT_COLUMNS: readonly FixedColumnKey[] = ["bolsaoMotivo", "bolsaoDesde"]
/** Ocultas por padrão. */
export const HIDDEN_BY_DEFAULT_COLUMNS: readonly FixedColumnKey[] = ["cotacaoNaoFechada", "bolsaoMotivo", "bolsaoDesde"]

export const DEFAULT_VISIBLE_COLUMNS: readonly TableColumnKey[] = TABLE_COLUMN_KEYS.filter((key) => !HIDDEN_BY_DEFAULT_COLUMNS.includes(key))

/** Colunas que ordenam no servidor (as do Bolsão ficam de fora até a #50). */
export const SORTABLE_COLUMNS = TABLE_COLUMN_KEYS.filter((key) => !IN_DEVELOPMENT_COLUMNS.includes(key))

export function isSortableColumn(key: string): key is TableColumnKey {
    return (SORTABLE_COLUMNS as readonly string[]).includes(key) || isCustomColumn(key)
}

export type SortDirection = "asc" | "desc"
export interface TableSort {
    coluna: TableColumnKey
    direcao: SortDirection
}

/** `"diasParado:asc"` → ordenação; inválida ou vazia → `null` (ordem do funil). */
export function parseTableSort(raw: string | null | undefined): TableSort | null {
    if (!raw) return null
    const index = raw.lastIndexOf(":")
    if (index <= 0) return null
    const coluna = raw.slice(0, index)
    const direcao = raw.slice(index + 1)
    if (!isSortableColumn(coluna) || (direcao !== "asc" && direcao !== "desc")) return null
    return { coluna, direcao }
}

/** Formato aceito em `ordem`, gerado das colunas ordenáveis (descrição do schema e mensagem de erro). */
export const TABLE_SORT_HELP = `Use coluna:asc ou coluna:desc. Colunas: ${SORTABLE_COLUMNS.join(", ")}; campo personalizado: campo:{chave}. Vazio = ordem do funil.`

export const serializeTableSort = (sort: TableSort | null): string => (sort ? `${sort.coluna}:${sort.direcao}` : "")

/** Clicar no cabeçalho: outra coluna começa crescente; a mesma coluna inverte. */
export function nextTableSort(current: TableSort | null, coluna: TableColumnKey): TableSort {
    if (current?.coluna === coluna) return { coluna, direcao: current.direcao === "asc" ? "desc" : "asc" }
    return { coluna, direcao: "asc" }
}

export type SortValue = string | number | null

/** Compara dois valores de ordenação; vazios sempre por último, em qualquer direção. */
export function compareSortValues(a: SortValue, b: SortValue, direcao: SortDirection): number {
    const emptyA = a === null || a === ""
    const emptyB = b === null || b === ""
    if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1
    const factor = direcao === "asc" ? 1 : -1
    if (typeof a === "number" && typeof b === "number") return (a - b) * factor
    return String(a).localeCompare(String(b), "pt-BR", { numeric: true, sensitivity: "base" }) * factor
}

/** Posição da etapa na ordem do quadro da empresa (Perdido e Opt-out depois do kanban). */
export const stageRank = (etapa: LeadStage, board: FunnelBoardDto = DEFAULT_FUNNEL_BOARD) => stageIndex(board, etapa)

/**
 * Colunas guardadas da pessoa → colunas válidas: Cliente e Etapa sempre, campos que deixaram de
 * existir (ou sem permissão) saem, colunas "Em desenvolvimento" nunca entram.
 */
export function sanitizeVisibleColumns(stored: readonly string[] | null | undefined, customKeys: readonly string[]): TableColumnKey[] {
    const allowedCustom = new Set(customKeys.map(customColumnKey))
    const source = stored ?? DEFAULT_VISIBLE_COLUMNS
    const result: TableColumnKey[] = []
    for (const key of [...REQUIRED_COLUMNS, ...source]) {
        if (result.includes(key as TableColumnKey)) continue
        if (isCustomColumn(key)) {
            if (allowedCustom.has(key)) result.push(key)
            continue
        }
        if ((TABLE_COLUMN_KEYS as readonly string[]).includes(key) && !IN_DEVELOPMENT_COLUMNS.includes(key as FixedColumnKey)) result.push(key as FixedColumnKey)
    }
    return result
}
