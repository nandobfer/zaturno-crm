"use client"

import { useEffect, useState, type RefObject } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { slotAt } from "../utils/layout"
import { GRID_HEIGHT, HOUR_PX } from "../utils/grid"

interface AgendaPointerGuideProps {
    /** Área rolável da grade (o que fica visível). */
    scrollRef: RefObject<HTMLDivElement | null>
    /** Corpo da grade (referência do `top`). */
    bodyRef: RefObject<HTMLDivElement | null>
    /** Coluna de horas (a linha começa depois dela). */
    gutterRef: RefObject<HTMLDivElement | null>
}

const HOVER_QUERY = "(hover: hover) and (pointer: fine)"

const inside = (x: number, y: number, rect: DOMRect) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom

/** Posição (px no corpo) da linha para o ponteiro em `x`/`y`, ou `null` fora da área visível das colunas de dias. */
function guideTop(x: number, y: number, scroll: HTMLElement, body: HTMLElement, gutter: HTMLElement): number | null {
    const visible = scroll.getBoundingClientRect()
    const rect = body.getBoundingClientRect()
    if (!inside(x, y, visible) || !inside(x, y, rect) || x < gutter.getBoundingClientRect().right) return null
    return Math.max(0, Math.min(GRID_HEIGHT, y - rect.top))
}

/**
 * Linha guia horizontal na altura do mouse, atravessando todas as colunas de dias, com o horário
 * (encaixado, o mesmo que o clique agendaria) na coluna de horas. Escuta a `window`, então continua
 * viva enquanto se arrasta ou ajusta um compromisso; não captura o ponteiro. Só em telas com hover.
 */
export function AgendaPointerGuide(props: AgendaPointerGuideProps) {
    const hover = useMediaQuery(HOVER_QUERY)
    return hover ? <PointerGuideLine {...props} /> : null
}

function PointerGuideLine({ scrollRef, bodyRef, gutterRef }: AgendaPointerGuideProps) {
    const [top, setTop] = useState<number | null>(null)

    useEffect(() => {
        let last: { x: number; y: number } | null = null
        let frame: number | null = null
        let pending = false
        const update = () => {
            pending = false
            const scroll = scrollRef.current
            const body = bodyRef.current
            const gutter = gutterRef.current
            setTop(last && scroll && body && gutter ? guideTop(last.x, last.y, scroll, body, gutter) : null)
        }
        const schedule = () => {
            if (pending) return
            pending = true
            frame = requestAnimationFrame(update)
        }
        const move = (event: PointerEvent) => {
            if (event.pointerType !== "mouse") return
            last = { x: event.clientX, y: event.clientY }
            schedule()
        }
        const leave = () => {
            last = null
            schedule()
        }
        const scroll = scrollRef.current
        window.addEventListener("pointermove", move)
        document.documentElement.addEventListener("pointerleave", leave)
        scroll?.addEventListener("scroll", schedule, { passive: true })
        return () => {
            window.removeEventListener("pointermove", move)
            document.documentElement.removeEventListener("pointerleave", leave)
            scroll?.removeEventListener("scroll", schedule)
            if (pending && frame !== null) cancelAnimationFrame(frame)
        }
    }, [scrollRef, bodyRef, gutterRef])

    return (
        <AnimatePresence>
            {top !== null && (
                <motion.div
                    key="guide"
                    className="pointer-events-none absolute inset-x-0 z-[5]"
                    style={{ top }}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    data-testid="agenda-pointer-guide"
                    aria-hidden
                >
                    <span className="absolute left-0 w-14 -translate-y-1/2 bg-card pr-2 text-right text-[10px] font-medium text-foreground tabular-nums">{slotAt(top, HOUR_PX)}</span>
                    <div className="ml-14 h-px bg-foreground/40" />
                </motion.div>
            )}
        </AnimatePresence>
    )
}
