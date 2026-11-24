"use client"

import { useEffect, useState } from "react"
import { motion } from "framer-motion"
import { useDraggable } from "@dnd-kit/core"
import { CSS } from "@dnd-kit/utilities"
import { getColor } from "@/lib/constants/color-palette"
import { cn } from "@/lib/utils"
import { useResizeGesture } from "../hooks/useResizeGesture"
import type { AppointmentDto } from "../types"
import { hourLabel } from "../utils/format"
import { HOUR_PX, heightOf } from "../utils/grid"
import { resizedEnd, resizePreviewHeight } from "../utils/layout"
import { AppointmentResizeHandle } from "./AppointmentResizeHandle"

interface AppointmentBlockProps {
    item: AppointmentDto
    top: number
    height: number
    lane: number
    lanes: number
    /** Sem animação de posição (logo depois de soltar: o bloco já está no lugar novo). */
    instant: boolean
    showResponsible: boolean
    onOpen: (item: AppointmentDto) => void
    /** Borda inferior arrastada: novo fim (só chamado quando muda). */
    onResize: (item: AppointmentDto, fim: string) => void
}

/** Teto para manter a altura soltada caso a resposta otimista não chegue. */
const PENDING_MAX_MS = 1000

/**
 * Compromisso na grade da Agenda: arrastável (dnd-kit) e com a posição animada (Framer Motion) — ao
 * reagendar com falha, volta ao lugar animado. A borda inferior ajusta o fim: a altura segue o
 * ponteiro sem degraus e, ao soltar, o fim anda de 15 em 15 minutos a partir do fim atual.
 */
export function AppointmentBlock({ item, top, height, lane, lanes, instant, showResponsible, onOpen, onResize }: AppointmentBlockProps) {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: item.id, data: { item } })
    // Altura já soltada, mantida até o fim do compromisso mudar (resposta otimista) para não "pular" de volta.
    const [pending, setPending] = useState<number | null>(null)
    const [seenFim, setSeenFim] = useState(item.fim)
    if (seenFim !== item.fim) {
        setSeenFim(item.fim)
        if (pending !== null) setPending(null)
    }
    useEffect(() => {
        if (pending === null) return
        const timer = setTimeout(() => setPending(null), PENDING_MAX_MS)
        return () => clearTimeout(timer)
    }, [pending])

    const resize = useResizeGesture({
        onEnd: (deltaPx) => {
            const fim = resizedEnd(item.inicio, item.fim, (deltaPx / HOUR_PX) * 60)
            if (fim === item.fim) return
            setPending(heightOf(item.inicio, fim))
            onResize(item, fim)
        },
    })

    const color = getColor(item.cor)
    const width = 100 / lanes
    const shownHeight = resize.resizing ? resizePreviewHeight(item.inicio, item.fim, resize.deltaPx, HOUR_PX) : (pending ?? height)
    const still = instant || resize.resizing || pending !== null
    return (
        <motion.div
            className="group absolute px-0.5"
            initial={false}
            animate={{ top, height: shownHeight, left: `${lane * width}%`, width: `${width}%` }}
            transition={still ? { duration: 0 } : { duration: 0.22, ease: "easeOut" }}
            style={{ zIndex: isDragging || resize.resizing ? 30 : 10 }}
            data-testid={`appointment-${item.id}`}
            data-height={shownHeight}
        >
            <button
                ref={setNodeRef}
                type="button"
                {...listeners}
                {...attributes}
                onClick={() => onOpen(item)}
                aria-label={`${item.tipoNome} com ${item.clientNome}, das ${hourLabel(item.inicio)} às ${hourLabel(item.fim)}`}
                style={{ transform: CSS.Translate.toString(transform), borderLeftColor: color.hex, backgroundColor: `${color.hex}1f` }}
                className={cn(
                    "flex h-full w-full cursor-grab flex-col overflow-hidden rounded-md border-l-4 px-1.5 py-1 text-left text-[11px] leading-tight shadow-sm transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    isDragging && "cursor-grabbing shadow-lg ring-1 ring-primary/40",
                    resize.resizing && "shadow-lg ring-1 ring-primary/40",
                )}
            >
                <span className="truncate font-semibold">
                    {hourLabel(item.inicio)} · {item.tipoNome}
                </span>
                <span className="truncate">{item.clientNome}</span>
                {showResponsible && item.responsavelNome && <span className="truncate text-muted-foreground">{item.responsavelNome}</span>}
            </button>
            {!isDragging && <AppointmentResizeHandle itemId={item.id} active={resize.resizing} handlers={resize.handlers} />}
        </motion.div>
    )
}
