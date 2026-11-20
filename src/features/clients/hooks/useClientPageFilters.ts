"use client"

import { useCallback, useMemo } from "react"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { DEFAULT_HISTORY_FILTERS, HISTORY_CATEGORIES, HISTORY_STATUSES, migrateLegacyFilters, type HistoryFilters } from "@/features/proposals/utils/client-history"

export const CLIENT_PAGE_TABS = ["visao-geral", "historico"] as const
export type ClientPageTab = (typeof CLIENT_PAGE_TABS)[number]

export interface ClientPageFilters extends HistoryFilters {
    aba: ClientPageTab
    /** Página da tabela do histórico (vazio = 1). */
    pagina: string
}

interface ClientPageUrl extends ClientPageFilters {
    /** Parâmetros antigos (links já compartilhados): lidos como `categoria`/`status` e tirados da URL na próxima troca. */
    tipo: string
    situacao: string
    resultado: string
}

export const DEFAULT_CLIENT_PAGE_FILTERS: ClientPageFilters = { aba: "visao-geral", ...DEFAULT_HISTORY_FILTERS, pagina: "" }

const LEGACY_DEFAULTS = { tipo: "", situacao: "", resultado: "" }
const URL_DEFAULTS: ClientPageUrl = { ...DEFAULT_CLIENT_PAGE_FILTERS, ...LEGACY_DEFAULTS }

const SCHEMA: UrlFilterSchema<ClientPageUrl> = {
    aba: urlFilterCodecs.string(CLIENT_PAGE_TABS),
    categoria: urlFilterCodecs.string(HISTORY_CATEGORIES),
    status: urlFilterCodecs.strings(HISTORY_STATUSES),
    envioDe: urlFilterCodecs.string(),
    envioAte: urlFilterCodecs.string(),
    vencDe: urlFilterCodecs.string(),
    vencAte: urlFilterCodecs.string(),
    pagina: urlFilterCodecs.string(),
    tipo: urlFilterCodecs.string(),
    situacao: urlFilterCodecs.string(),
    resultado: urlFilterCodecs.string(),
}

export function resolveClientPageFilters(values: ClientPageUrl, canSeeHistory: boolean): ClientPageFilters {
    const { tipo, situacao, resultado, aba: requested, pagina, ...history } = values
    const aba = canSeeHistory || requested === "visao-geral" ? requested : "visao-geral"
    return { aba, pagina, ...migrateLegacyFilters(history, { tipo, situacao, resultado }) }
}

/**
 * Aba, filtros e página do histórico na URL da página do cliente (padrões omitidos). Sem permissão de
 * ver cotações nem propostas, a aba do histórico não existe: o link que a pede abre na Visão geral.
 */
export function useClientPageFilters(canSeeHistory: boolean) {
    const [values, setValues] = useUrlFilters(URL_DEFAULTS, SCHEMA)
    const filters = useMemo(() => resolveClientPageFilters(values, canSeeHistory), [canSeeHistory, values])
    const setFilters = useCallback(
        (update: (current: ClientPageFilters) => ClientPageFilters) =>
            setValues((current) => ({ ...update(resolveClientPageFilters(current, true)), ...LEGACY_DEFAULTS })),
        [setValues],
    )
    return { filters, setFilters }
}
