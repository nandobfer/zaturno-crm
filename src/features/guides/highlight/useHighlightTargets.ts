"use client"

import { useEffect, useMemo, useState } from "react"
import { useReducedMotion } from "framer-motion"
import { resolveTarget, type TargetResolution } from "./resolve-target"

export interface HighlightRect {
    top: number
    left: number
    width: number
    height: number
}

export interface HighlightItem {
    id: string
    /** Ordem do realce (1, 2…), a do passo. */
    order: number
    state: TargetResolution["state"]
    rect: HighlightRect | null
}

const rectOf = (element: HTMLElement): HighlightRect => {
    const rect = element.getBoundingClientRect()
    return { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
}

function snapshot(ids: readonly string[]): { items: HighlightItem[]; elements: (HTMLElement | null)[] } {
    const resolutions = ids.map((id) => resolveTarget(id))
    return {
        items: resolutions.map((resolution, index) => ({ id: resolution.id, order: index + 1, state: resolution.state, rect: resolution.state === "missing" ? null : rectOf(resolution.element) })),
        elements: resolutions.map((resolution) => (resolution.state === "missing" ? null : resolution.element)),
    }
}

const sameItems = (a: HighlightItem[], b: HighlightItem[]) =>
    a.length === b.length &&
    a.every((item, index) => {
        const other = b[index]!
        return item.id === other.id && item.state === other.state && item.rect?.top === other.rect?.top && item.rect?.left === other.rect?.left && item.rect?.width === other.rect?.width && item.rect?.height === other.rect?.height
    })

/**
 * Acompanha os alvos de um realce: resolve de novo quando o DOM muda (a pessoa abriu a aba → o realce sai do abridor
 * para o alvo) e reposiciona em rolagem e resize. Ao mudar os alvos, rola suavemente até o primeiro encontrado
 * (sem animação com movimento reduzido). Nada disso intercepta clique, rolagem ou foco.
 */
export function useHighlightTargets(ids: readonly string[], enabled = true): HighlightItem[] {
    const key = ids.join("|")
    const stableIds = useMemo(() => (key ? key.split("|") : []), [key])
    const reduceMotion = useReducedMotion() ?? false
    const [items, setItems] = useState<HighlightItem[]>([])

    useEffect(() => {
        if (!enabled || stableIds.length === 0) return
        let frame = 0
        const update = () => {
            cancelAnimationFrame(frame)
            frame = requestAnimationFrame(() => {
                const next = snapshot(stableIds).items
                setItems((current) => (sameItems(current, next) ? current : next))
            })
        }
        const first = snapshot(stableIds)
        update()
        const target = first.elements.find(Boolean)
        target?.scrollIntoView?.({ behavior: reduceMotion ? "auto" : "smooth", block: "center", inline: "nearest" })
        const observer = typeof MutationObserver === "undefined" ? null : new MutationObserver(update)
        observer?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "aria-hidden", "inert", "class", "style", "data-state"] })
        window.addEventListener("scroll", update, { capture: true, passive: true })
        window.addEventListener("resize", update, { passive: true })
        return () => {
            cancelAnimationFrame(frame)
            observer?.disconnect()
            window.removeEventListener("scroll", update, { capture: true })
            window.removeEventListener("resize", update)
        }
    }, [enabled, stableIds, reduceMotion])

    // Só os itens dos alvos atuais (ao trocar de passo, os anteriores somem no mesmo quadro).
    return useMemo(() => (enabled ? items.filter((item) => stableIds[item.order - 1] === item.id) : []), [enabled, items, stableIds])
}
