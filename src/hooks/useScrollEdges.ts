"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useReducedMotion } from "framer-motion"

export interface ScrollEdges {
    start: boolean
    end: boolean
}

/**
 * Faixa rolável na horizontal (abas, seletores segmentados): diz se há conteúdo escondido em cada borda (para o
 * degradê) e rola o item ativo (`activeSelector`) até ficar visível quando `active` muda.
 *
 * `stripOnly`: rola só a própria faixa, e só quando ela não cabe (seletores dentro de formulários). Sem ele, usa o
 * `scrollIntoView` das abas, que também pode rolar a página até a aba.
 */
export function useScrollEdges<T extends HTMLElement = HTMLDivElement>(active: string | undefined, activeSelector = '[aria-selected="true"]', stripOnly = false) {
    const ref = useRef<T>(null)
    const reduceMotion = useReducedMotion()
    const [edges, setEdges] = useState<ScrollEdges>({ start: false, end: false })

    const measure = useCallback(() => {
        const node = ref.current
        if (!node) return
        const start = node.scrollLeft > 1
        const end = node.scrollLeft + node.clientWidth < node.scrollWidth - 1
        setEdges((current) => (current.start === start && current.end === end ? current : { start, end }))
    }, [])

    useEffect(() => {
        const node = ref.current
        if (!node) return
        measure()
        node.addEventListener("scroll", measure, { passive: true })
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure)
        observer?.observe(node)
        return () => {
            node.removeEventListener("scroll", measure)
            observer?.disconnect()
        }
    }, [measure])

    useEffect(() => {
        const node = ref.current
        const selected = node?.querySelector<HTMLElement>(activeSelector)
        if (!node || !selected) return
        const behavior = reduceMotion ? "auto" : "smooth"
        if (!stripOnly) {
            selected.scrollIntoView?.({ inline: "nearest", block: "nearest", behavior })
            return
        }
        if (node.scrollWidth <= node.clientWidth) return
        // Posições na tela (já descontam a rolagem atual da faixa): rola só a diferença que falta para a opção aparecer.
        const strip = node.getBoundingClientRect()
        const item = selected.getBoundingClientRect()
        const delta = item.left < strip.left ? item.left - strip.left : item.right > strip.right ? item.right - strip.right : 0
        if (delta !== 0) node.scrollTo?.({ left: node.scrollLeft + delta, behavior })
    }, [active, activeSelector, reduceMotion, stripOnly])

    return { ref, edges }
}
