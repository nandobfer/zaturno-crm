"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { cn } from "@/lib/utils"

/**
 * Lista de abas de página (Configurações, Minha carteira, integrações): uma linha só, com rolagem
 * horizontal quando as abas não cabem. A aba ativa (`aria-selected`) rola até ficar visível e um
 * degradê nas bordas indica que há mais abas para os lados.
 */

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

interface PageTabListProps {
    label: string
    /** Valor da aba ativa: ao mudar, ela rola até ficar visível. */
    active?: string
    className?: string
    children: ReactNode
}

export function PageTabList({ label, active, className, children }: PageTabListProps) {
    const ref = useRef<HTMLDivElement>(null)
    const reduceMotion = useReducedMotion()
    const [edges, setEdges] = useState({ start: false, end: false })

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
        const selected = ref.current?.querySelector<HTMLElement>('[aria-selected="true"]')
        selected?.scrollIntoView?.({ inline: "nearest", block: "nearest", behavior: reduceMotion ? "auto" : "smooth" })
    }, [active, reduceMotion])

    return (
        <div className="relative min-w-0">
            <div ref={ref} role="tablist" aria-label={label} className={cn("flex w-full justify-start gap-1 overflow-x-auto overscroll-x-contain rounded-xl bg-muted p-1", className)}>
                {children}
            </div>
            <AnimatePresence initial={false}>
                {edges.start && <motion.span key="start" {...fade} aria-hidden data-edge="start" className="pointer-events-none absolute inset-y-0 left-0 w-8 rounded-l-xl bg-gradient-to-r from-muted to-transparent" />}
                {edges.end && <motion.span key="end" {...fade} aria-hidden data-edge="end" className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-xl bg-gradient-to-l from-muted to-transparent" />}
            </AnimatePresence>
        </div>
    )
}
