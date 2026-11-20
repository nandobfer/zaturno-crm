import { UNCLOSED_PERIOD_SHORTCUTS, UNCLOSED_REASONS, UNCLOSED_SITUATIONS } from "../constants"
import { unclosedQuoteFilterSchema, type UnclosedQuoteFilter } from "../schemas"

/**
 * Recortes da cotação não fechada como parâmetros planos (endereço da Lista do funil e corpo da API), com o
 * prefixo `nc` — PURO. `ncPeriodo` é um atalho ou `entre` (datas em `ncDe` e `ncAte`); sem ele, qualquer data.
 */

export const UNCLOSED_PARAM_KEYS = ["ncPeriodo", "ncDe", "ncAte", "ncSituacao", "ncMotivo", "ncProduto", "ncValorDe", "ncValorAte"] as const
export type UnclosedParamKey = (typeof UNCLOSED_PARAM_KEYS)[number]

/** Valor do período que pede as datas. */
export const UNCLOSED_PERIOD_BETWEEN = "entre"

type Scalar = string | number | null | undefined
type List = readonly string[] | null | undefined

export interface UnclosedParams {
    ncPeriodo?: Scalar
    ncDe?: Scalar
    ncAte?: Scalar
    ncSituacao?: List
    ncMotivo?: List
    ncProduto?: List
    ncValorDe?: Scalar
    ncValorAte?: Scalar
}

const known = <T extends string>(list: readonly T[], values: List): T[] => (values ?? []).filter((value): value is T => (list as readonly string[]).includes(value))

function amount(value: Scalar): number | null {
    if (value === null || value === undefined || value === "") return null
    const parsed = typeof value === "number" ? value : Number(String(value).replace(",", "."))
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

/** Parâmetros → filtro (o filtro "ligado" sempre sai com `periodo`, nulo = qualquer data). */
export function unclosedFilterFromParams(params: UnclosedParams): UnclosedQuoteFilter {
    const shortcut = known(UNCLOSED_PERIOD_SHORTCUTS, [String(params.ncPeriodo ?? "")])[0]
    const de = params.ncDe ? String(params.ncDe) : null
    const ate = params.ncAte ? String(params.ncAte) : null
    const periodo = shortcut ? { atalho: shortcut, de: null, ate: null } : params.ncPeriodo === UNCLOSED_PERIOD_BETWEEN && (de || ate) ? { atalho: null, de, ate } : null
    const situacoes = known(UNCLOSED_SITUATIONS, params.ncSituacao)
    const motivos = known(UNCLOSED_REASONS, params.ncMotivo)
    const productIds = (params.ncProduto ?? []).filter(Boolean)
    const valorDe = amount(params.ncValorDe)
    const valorAte = amount(params.ncValorAte)
    return {
        periodo,
        ...(situacoes.length ? { situacoes } : {}),
        ...(motivos.length ? { motivos } : {}),
        ...(productIds.length ? { productIds: [...productIds] } : {}),
        ...(valorDe !== null || valorAte !== null ? { valor: { de: valorDe, ate: valorAte } } : {}),
    }
}

/**
 * Primeira mensagem de erro dos recortes pelo schema compartilhado (o mesmo da API), ou `null` quando valem.
 * A Lista não consulta enquanto os recortes estão incompletos (ex.: "Entre datas" sem a data Até).
 */
export function unclosedParamsIssue(params: UnclosedParams): string | null {
    const parsed = unclosedQuoteFilterSchema.safeParse(unclosedFilterFromParams(params))
    return parsed.success ? null : (parsed.error.issues[0]?.message ?? "Recortes inválidos")
}

export interface UnclosedParamValues {
    ncPeriodo: string
    ncDe: string
    ncAte: string
    ncSituacao: string[]
    ncMotivo: string[]
    ncProduto: string[]
    ncValorDe: string
    ncValorAte: string
}

export const EMPTY_UNCLOSED_PARAMS: UnclosedParamValues = { ncPeriodo: "", ncDe: "", ncAte: "", ncSituacao: [], ncMotivo: [], ncProduto: [], ncValorDe: "", ncValorAte: "" }

/** Filtro → parâmetros planos (texto vazio e listas vazias = valor padrão, que o endereço omite). */
export function unclosedParamsFromFilter(filter: UnclosedQuoteFilter): UnclosedParamValues {
    const period = filter.periodo
    return {
        ncPeriodo: period?.atalho ?? (period?.de || period?.ate ? UNCLOSED_PERIOD_BETWEEN : ""),
        ncDe: period?.atalho ? "" : (period?.de ?? ""),
        ncAte: period?.atalho ? "" : (period?.ate ?? ""),
        ncSituacao: [...(filter.situacoes ?? [])],
        ncMotivo: [...(filter.motivos ?? [])],
        ncProduto: [...(filter.productIds ?? [])],
        ncValorDe: filter.valor?.de != null ? String(filter.valor.de) : "",
        ncValorAte: filter.valor?.ate != null ? String(filter.valor.ate) : "",
    }
}
