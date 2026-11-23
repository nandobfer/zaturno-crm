"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { screenTabPath } from "./screen-tabs"

export interface TabRouteOptions {
    /** Parâmetro antigo que escolhia a aba (`?secao=`, `?aba=`): vale uma vez, no redirecionamento, e sai da URL. */
    legacyParam?: string
    /** Mantém a query string ao trocar de aba (filtros comuns a todas as abas, como os do Dashboard). */
    keepQuery?: boolean
    /** Aba preferida no redirecionamento do caminho-base, se visível (ex.: a última aberta, lembrada no navegador). */
    preferred?: string | null
}

export interface TabRoute<T extends string> {
    /** Aba aberta; `null` enquanto as abas visíveis carregam ou enquanto o redirecionamento acontece. */
    active: T | null
    /** Vai para a aba (entrada nova no histórico: voltar e avançar trocam de aba). */
    go: (tab: T) => void
    href: (tab: T) => string
}

/**
 * Aba escolhida pelo caminho (ZC-27). `requested` é o segmento da aba na URL (ou `null` no caminho-base); `visible`, as
 * abas que a pessoa pode ver (`null` enquanto carrega). Caminho-base, aba desconhecida ou sem permissão → redireciona
 * (sem entrada no histórico) para a aba do parâmetro antigo, se visível, ou para a primeira visível.
 */
export function useTabRoute<T extends string>(basePath: string, visible: readonly T[] | null, requested: string | null, options: TabRouteOptions = {}): TabRoute<T> {
    const router = useRouter()
    const searchParams = useSearchParams()
    const { legacyParam, keepQuery, preferred } = options
    const active = visible && requested && visible.includes(requested as T) ? (requested as T) : null
    const legacy = legacyParam ? (searchParams?.get(legacyParam) ?? null) : null

    let target: string | null = null
    if (visible && visible.length > 0) {
        const fallback = [legacy, preferred].find((value): value is T => Boolean(value) && visible.includes(value as T)) ?? visible[0]!
        const params = new URLSearchParams(searchParams?.toString() ?? "")
        if (legacyParam) params.delete(legacyParam)
        const query = params.toString()
        if (!active) target = `${screenTabPath(basePath, fallback)}${query ? `?${query}` : ""}`
        else if (legacy) target = `${screenTabPath(basePath, active)}${query ? `?${query}` : ""}`
    }

    useEffect(() => {
        if (target) router.replace(target, { scroll: false })
    }, [target, router])

    const href = useCallback(
        (tab: T) => {
            const query = keepQuery ? (searchParams?.toString() ?? "") : ""
            return `${screenTabPath(basePath, tab)}${query ? `?${query}` : ""}`
        },
        [basePath, keepQuery, searchParams],
    )
    const go = useCallback(
        (tab: T) => {
            if (tab !== active) router.push(href(tab), { scroll: false })
        },
        [active, href, router],
    )

    return { active, go, href }
}

export interface GuardedTab<T extends string> {
    select: (tab: T) => void
    /** Aba pedida com alterações não salvas (abre a confirmação de descarte). */
    pendingTab: T | null
    confirmDiscard: () => void
    cancelDiscard: () => void
}

/** Troca de aba por caminho com confirmação quando a aba atual tem alterações não salvas (a aba nova remonta limpa). */
export function useGuardedTab<T extends string>(route: Pick<TabRoute<T>, "active" | "go">, dirty: boolean, onDiscard?: () => void): GuardedTab<T> {
    const [pendingTab, setPendingTab] = useState<T | null>(null)
    const { active, go } = route
    return {
        select: (tab) => {
            if (tab === active) return
            if (dirty) setPendingTab(tab)
            else go(tab)
        },
        pendingTab,
        confirmDiscard: () => {
            const next = pendingTab
            setPendingTab(null)
            onDiscard?.()
            if (next) go(next)
        },
        cancelDiscard: () => setPendingTab(null),
    }
}
