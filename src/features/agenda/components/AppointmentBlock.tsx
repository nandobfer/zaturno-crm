"use client"

import { motion } from "framer-motion"
import { useDraggable } from "@dnd-kit/core"
import { CSS } from "@dnd-kit/utilities"
import { getColor } from "@/lib/constants/color-palette"
import { cn } from "@/lib/utils"
import type { AppointmentDto } from "../types"
import { hourLabel } from "../utils/format"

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
}

/**
 * Compromisso na grade da Agenda: arrastável (dnd-kit) e com a posição animada (Framer Motion) — ao
 * reagendar com falha, volta ao lugar animado.
 */
export function AppointmentBlock({ item, top, height, lane, lanes, instant, showResponsible, onOpen }: AppointmentBlockProps) {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: item.id, data: { item } })
    const color = getColor(item.cor)
    const width = 100 / lanes
    return (
        <motion.div
            className="absolute px-0.5"
            initial={false}
            animate={{ top, height, left: `${lane * width}%`, width: `${width}%` }}
            transition={instant ? { duration: 0 } : { duration: 0.22, ease: "easeOut" }}
            style={{ zIndex: isDragging ? 30 : 10 }}
            data-testid={`appointment-${item.id}`}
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
                )}
            >
                <span className="truncate font-semibold">
                    {hourLabel(item.inicio)} · {item.tipoNome}
                </span>
                <span className="truncate">{item.clientNome}</span>
                {showResponsible && item.responsavelNome && <span className="truncate text-muted-foreground">{item.responsavelNome}</span>}
            </button>
        </motion.div>
    )
}
