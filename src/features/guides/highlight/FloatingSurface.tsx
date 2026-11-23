"use client"

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { motion, useReducedMotion } from "framer-motion"
import { cn } from "@/lib/utils"
import { panelPlacement, type PanelPlacement } from "./placement"
import { GUIDE_OVERLAY_ATTRIBUTE } from "./resolve-target"
import type { HighlightRect } from "./useHighlightTargets"

const CORNER_STYLE: Record<Extract<PanelPlacement, { mode: "fixed" }>["corner"], CSSProperties> = {
    "bottom-right": { right: 24, bottom: 96 },
    "bottom-left": { left: 24, bottom: 24 },
    "top-right": { right: 24, top: 80 },
    bottom: { left: 8, right: 8, bottom: 8 },
    top: { left: 8, right: 8, top: 72 },
}

interface FloatingSurfaceProps {
    /** Primeiro alvo destacado (o painel fica ao lado, sem cobri-lo). */
    anchor: HighlightRect | null
    mobile: boolean
    label: string
    testId: string
    /** Largura do painel no computador (px). Padrão: 360 (legenda do agente). */
    width?: number
    /** Altura máxima do painel no computador (px); sem valor, cresce com o conteúdo. */
    maxHeight?: number
    /** Altura fixa no computador (px), ex.: a conversa aberta dentro do painel do guia; limitada por `maxHeight`. */
    height?: number
    className?: string
    children: ReactNode
}

/**
 * Painel flutuante NÃO modal do guia e da legenda do agente (ZC-24): ao lado do alvo ou fixo num canto que não o
 * cobre (no celular, faixa inferior ou superior). Não há fundo, não trava a rolagem nem prende o foco: só ele recebe
 * cliques; o resto da tela continua utilizável.
 */
export function FloatingSurface({ anchor, mobile, label, testId, width = 360, maxHeight, height, className, children }: FloatingSurfaceProps) {
    const reduceMotion = useReducedMotion() ?? false
    const ref = useRef<HTMLDivElement>(null)
    const [size, setSize] = useState({ width, height: 220 })

    useLayoutEffect(() => {
        const node = ref.current
        if (!node || typeof ResizeObserver === "undefined") return
        const measure = () => setSize((current) => (current.width === node.offsetWidth && current.height === node.offsetHeight ? current : { width: node.offsetWidth || current.width, height: node.offsetHeight || current.height }))
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(node)
        return () => observer.disconnect()
    }, [])

    if (typeof document === "undefined") return null
    const viewport = { width: window.innerWidth, height: window.innerHeight }
    const placement = panelPlacement(anchor, size, viewport, mobile)
    const style: CSSProperties = {
        ...(placement.mode === "anchored" ? { top: placement.top, left: placement.left } : CORNER_STYLE[placement.corner]),
        ...(mobile ? {} : { width, maxWidth: "calc(100vw - 24px)", ...(maxHeight ? { maxHeight: `min(${maxHeight}px, calc(100vh - 24px))` } : {}), ...(height ? { height } : {}) }),
    }

    return createPortal(
        <motion.div
            ref={ref}
            role="dialog"
            aria-modal="false"
            aria-label={label}
            data-testid={testId}
            {...{ [GUIDE_OVERLAY_ATTRIBUTE]: "" }}
            data-placement={placement.mode === "anchored" ? "anchored" : placement.corner}
            initial={{ opacity: 0, y: reduceMotion ? 0 : 8, scale: reduceMotion ? 1 : 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, ...(placement.mode === "anchored" ? { top: placement.top, left: placement.left } : {}) }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
            transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 32 }}
            style={style}
            className={cn("fixed z-popover flex flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-2xl shadow-primary/10", mobile && "max-h-[60vh]", className)}
        >
            {children}
        </motion.div>,
        document.body,
    )
}
