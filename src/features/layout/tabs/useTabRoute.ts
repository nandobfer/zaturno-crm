"use client"

import { useCallback, useEffect, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { useNavigationGuardRegistry } from "../components/NavigationGuardProvider"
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
    /** Segmentos do caminho depois da aba (a sub-aba, quando houver). */
    rest: string[]
    /** Vai para a aba (reescreve a entrada atual: a aba não entra no histórico). */
    go: (tab: T) => void
    href: (tab: T) => string
}

/** O caminho é a própria base ou fica abaixo dela. */
export function isUnderBase(pathname: string | null, basePath: string): boolean {
    const base = basePath.replace(/\/+$/, "")
    return Boolean(pathname) && (pathname === base || pathname!.startsWith(`${base}/`))
}

/** Segmentos do caminho depois de `basePath` (`/acme/configuracoes/whatsapp/templates` → `["whatsapp", "templates"]`). */
export function segmentsAfter(pathname: string | null, basePath: string): string[] {
    const base = basePath.replace(/\/+$/, "")
    if (!pathname || (pathname !== base && !pathname.startsWith(`${base}/`))) return []
    return pathname.slice(base.length).split("/").filter(Boolean).map(decodeURIComponent)
}

/**
 * Aba escolhida pelo caminho (ZC-27): o segmento logo depois de `basePath` (`/acme/configuracoes/<aba>`). `visible` são
 * as abas que a pessoa pode ver (`null` enquanto carrega). Caminho-base, aba desconhecida ou sem permissão →
 * redireciona (sem entrada no histórico) para a aba do parâmetro antigo, a preferida ou a primeira visível.
 *
 * Trocar de aba reescreve a entrada atual (`replaceState`, como no Opex — ZC-59): a URL muda, mas a aba não entra no
 * histórico; o voltar sai da tela. O estado vai `null` para o App Router sincronizar `usePathname` (com `__NA` ele
 * não sincroniza). A tela não remonta (formulários das outras abas e a rolagem ficam). A troca passa por `settle`
 * da proteção de alterações: a sentinela sai antes, para a aba antiga não ficar embaixo dela. Recarregar ou abrir
 * o link cai na página da aba (`[aba]/page.tsx`), que monta a mesma tela.
 */
export function useTabRoute<T extends string>(basePath: string, visible: readonly T[] | null, options: TabRouteOptions = {}): TabRoute<T> {
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const { settle } = useNavigationGuardRegistry()
    const { legacyParam, keepQuery, preferred } = options
    const [requested, ...rest] = segmentsAfter(pathname, basePath)
    const active = visible && requested && visible.includes(requested as T) ? (requested as T) : null
    const legacy = legacyParam ? (searchParams?.get(legacyParam) ?? null) : null

    // Fora da base (ex.: painel de outra aba ainda montado na animação de saída), a tela não é dona do caminho: não redireciona.
    const onBase = isUnderBase(pathname, basePath)
    let target: string | null = null
    if (onBase && visible && visible.length > 0) {
        const fallback = [legacy, preferred].find((value): value is T => Boolean(value) && visible.includes(value as T)) ?? visible[0]!
        const params = new URLSearchParams(searchParams?.toString() ?? "")
        if (legacyParam) params.delete(legacyParam)
        const query = params.toString()
        if (!active) target = `${screenTabPath(basePath, fallback)}${query ? `?${query}` : ""}`
        else if (legacy) target = `${screenTabPath(basePath, active)}${[...rest].map((segment) => `/${segment}`).join("")}${query ? `?${query}` : ""}`
    }

    useEffect(() => {
        if (target) window.history.replaceState(null, "", target)
    }, [target])

    const href = useCallback(
        (tab: T) => {
            const query = keepQuery ? (searchParams?.toString() ?? "") : ""
            return `${screenTabPath(basePath, tab)}${query ? `?${query}` : ""}`
        },
        [basePath, keepQuery, searchParams],
    )
    const go = useCallback(
        (tab: T) => {
            if (tab === active) return
            const target = href(tab)
            settle(() => window.history.replaceState(null, "", target))
        },
        [active, href, settle],
    )

    return { active, rest: active ? rest : [], go, href }
}

export interface GuardedTab<T extends string> {
    select: (tab: T) => void
    /** Aba pedida com alterações não salvas (abre a confirmação de descarte). */
    pendingTab: T | null
    confirmDiscard: () => void
    cancelDiscard: () => void
}

/** Troca de aba por caminho com confirmação quando a aba atual tem alterações não salvas. */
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
