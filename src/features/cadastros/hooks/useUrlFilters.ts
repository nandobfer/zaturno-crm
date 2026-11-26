"use client"

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from "react"
import { rememberListSearch } from "@/features/layout/utils/list-return"
import { parseUrlFilters, serializeUrlFilters, type UrlFilterSchema } from "../url-filters"

// Os codecs e a (de)serialização vivem em `../url-filters` (módulo puro): as telas declaram o schema dos filtros em
// arquivos sem `"use client"`, lidos também pelo servidor. Este arquivo é só o hook e o que toca o navegador.
export { parseUrlFilters, serializeAllUrlFilters, serializeUrlFilters, urlFilterCodecs } from "../url-filters"
export type { UrlFilterCodec, UrlFilterSchema } from "../url-filters"

const URL_FILTERS_CHANGE_EVENT = "crm:url-filters-change"

/**
 * Tira vários filtros da URL de uma vez (ex.: "Limpar filtros" de uma tela com dois grupos de
 * filtros); chamar dois `setValues` seguidos faria o segundo regravar o que o primeiro tirou.
 */
export function clearUrlFilters(keys: readonly string[]): void {
    const url = new URL(window.location.href)
    for (const key of keys) url.searchParams.delete(key)
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`)
    window.dispatchEvent(new Event(URL_FILTERS_CHANGE_EVENT))
}

/**
 * Exceção à regra do `replaceState`: empilha uma entrada com os parâmetros trocados (vazio/`null` sai da URL) e a
 * marca `mark` no estado do histórico, avisando os `useUrlFilters` da tela. Uso único hoje: abrir a conversa pela
 * lista no celular (ZC-59), para o voltar do aparelho fechar a conversa. O estado atual (do App Router) é mantido.
 */
export function pushUrlParams(changes: Readonly<Record<string, string | null>>, mark: string): void {
    const url = new URL(window.location.href)
    for (const [key, value] of Object.entries(changes)) {
        if (value) url.searchParams.set(key, value)
        else url.searchParams.delete(key)
    }
    const state: unknown = window.history.state
    window.history.pushState({ ...(state && typeof state === "object" ? state : {}), [mark]: true }, "", `${url.pathname}${url.search}${url.hash}`)
    window.dispatchEvent(new Event(URL_FILTERS_CHANGE_EVENT))
}

/** A entrada atual do histórico foi empilhada por `pushUrlParams` com esta marca. */
export function isMarkedHistoryEntry(mark: string): boolean {
    const state: unknown = window.history.state
    return Boolean(state && typeof state === "object" && (state as Record<string, unknown>)[mark] === true)
}

function subscribe(onStoreChange: () => void): () => void {
    window.addEventListener("popstate", onStoreChange)
    window.addEventListener(URL_FILTERS_CHANGE_EVENT, onStoreChange)

    return () => {
        window.removeEventListener("popstate", onStoreChange)
        window.removeEventListener(URL_FILTERS_CHANGE_EVENT, onStoreChange)
    }
}

function getSnapshot(): string {
    return window.location.search
}

function getServerSnapshot(): string {
    return ""
}

export function useUrlFilters<T extends object>(
    defaults: T,
    schema: UrlFilterSchema<T>,
    getFallback?: () => T | null,
    navigationSearch?: string,
): [T, Dispatch<SetStateAction<T>>, () => void] {
    const browserSearch = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
    const normalizedNavigationSearch = useMemo(() => {
        if (navigationSearch === undefined) return undefined
        const serialized = navigationSearch.startsWith("?")
            ? navigationSearch.slice(1)
            : navigationSearch
        return serialized ? `?${serialized}` : ""
    }, [navigationSearch])
    const [optimisticSearch, setOptimisticSearch] = useState<string | null>(null)
    // O fallback (ex.: preferência salva) vale só até a primeira interação.
    const [canUseFallback, setCanUseFallback] = useState(true)
    // Navegação nova descarta a busca otimista (ajuste de estado durante o render, padrão React).
    const [lastNavigationSearch, setLastNavigationSearch] = useState(normalizedNavigationSearch)
    if (lastNavigationSearch !== normalizedNavigationSearch) {
        setLastNavigationSearch(normalizedNavigationSearch)
        setOptimisticSearch(null)
    }
    const search = normalizedNavigationSearch === undefined
        ? browserSearch
        : optimisticSearch ?? normalizedNavigationSearch
    const parseCurrent = useCallback((currentSearch: string) => {
        const params = new URLSearchParams(currentSearch)
        const hasExplicitValue = (Object.keys(schema) as Array<keyof T>)
            .some((key) => params.has(String(key)))
        const base = hasExplicitValue || !canUseFallback
            ? defaults
            : getFallback?.() ?? defaults
        return parseUrlFilters(currentSearch, base, schema)
    }, [canUseFallback, defaults, getFallback, schema])
    const values = useMemo(() => parseCurrent(search), [parseCurrent, search])
    // A trilha das telas de detalhe volta para esta lista com os mesmos filtros (#188).
    useEffect(() => rememberListSearch(window.location.pathname, search), [search])

    const setValues = useCallback<Dispatch<SetStateAction<T>>>((next) => {
        const current = parseCurrent(search)
        const resolved = typeof next === "function"
            ? (next as (previous: T) => T)(current)
            : next
        setCanUseFallback(false)
        const nextSearch = serializeUrlFilters(search, resolved, defaults, schema)
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`

        if (normalizedNavigationSearch !== undefined) {
            setOptimisticSearch(nextSearch ? `?${nextSearch}` : "")
        }
        window.history.replaceState(window.history.state, "", nextUrl)
        window.dispatchEvent(new Event(URL_FILTERS_CHANGE_EVENT))
    }, [defaults, normalizedNavigationSearch, parseCurrent, schema, search])

    const reset = useCallback(() => setValues(defaults), [defaults, setValues])

    return [values, setValues, reset]
}
