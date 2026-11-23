"use client"

import { useCallback, useMemo } from "react"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { visibleScreenTabs } from "@/features/layout/tabs/screen-tabs"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { CLIENT_PAGE_SCREEN_TABS, CLIENT_PAGE_TABS, type ClientPageTab } from "../constants"
import { DEFAULT_HISTORY_FILTERS, HISTORY_CATEGORIES, HISTORY_STATUSES, migrateLegacyFilters, type HistoryFilters } from "@/features/proposals/utils/client-history"

export { CLIENT_PAGE_SCREEN_TABS, CLIENT_PAGE_TABS, type ClientPageTab }

export interface ClientPageFilters extends HistoryFilters {
    /** Página da tabela do histórico (vazio = 1). */
    pagina: string
}

interface ClientPageUrl extends ClientPageFilters {
    /** Parâmetros antigos (links já compartilhados): lidos como `categoria`/`status` e tirados da URL na próxima troca. */
    tipo: string
    situacao: string
    resultado: string
}

export const DEFAULT_CLIENT_PAGE_FILTERS: ClientPageFilters = { ...DEFAULT_HISTORY_FILTERS, pagina: "" }

const LEGACY_DEFAULTS = { tipo: "", situacao: "", resultado: "" }
const URL_DEFAULTS: ClientPageUrl = { ...DEFAULT_CLIENT_PAGE_FILTERS, ...LEGACY_DEFAULTS }

const SCHEMA: UrlFilterSchema<ClientPageUrl> = {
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

export function resolveClientPageFilters(values: ClientPageUrl): ClientPageFilters {
    const { tipo, situacao, resultado, pagina, ...history } = values
    return { pagina, ...migrateLegacyFilters(history, { tipo, situacao, resultado }) }
}

/** Filtros e página do histórico na URL da página do cliente (padrões omitidos); a aba fica no caminho. */
export function useClientPageFilters() {
    const [values, setValues] = useUrlFilters(URL_DEFAULTS, SCHEMA)
    const filters = useMemo(() => resolveClientPageFilters(values), [values])
    const setFilters = useCallback(
        (update: (current: ClientPageFilters) => ClientPageFilters) => setValues((current) => ({ ...update(resolveClientPageFilters(current)), ...LEGACY_DEFAULTS })),
        [setValues],
    )
    return { filters, setFilters }
}

/**
 * Aba da página do cliente pelo caminho (`/{empresa}/clientes/{id}/<aba>`, ZC-27): a base e o endereço antigo `?aba=`
 * redirecionam. Sem permissão de ver cotações nem propostas, a aba do histórico não existe e cai na Visão geral.
 */
export function useClientPageTab(slug: string, clientId: string) {
    const { canAny, isLoading } = usePermissions()
    const visible = isLoading ? null : visibleScreenTabs(CLIENT_PAGE_SCREEN_TABS, canAny)
    return useTabRoute<ClientPageTab>(`/${slug}/clientes/${clientId}`, visible, { legacyParam: "aba" })
}
