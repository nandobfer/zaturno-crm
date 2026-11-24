"use client"

import { useMemo, useRef, useState, type MouseEvent } from "react"
import { DndContext, PointerSensor, KeyboardSensor, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { cn } from "@/lib/utils"
import { AGENDA_START_HOUR } from "../constants"
import type { AppointmentDto } from "../types"
import { weekdayLabel } from "../utils/format"
import { GRID_HEIGHT, HOUR_PX, HOURS, heightOf, topOf } from "../utils/grid"
import { layoutDay, shiftedSlot, slotAt } from "../utils/layout"
import { AgendaNowIndicator } from "./AgendaNowIndicator"
import { AgendaPointerGuide } from "./AgendaPointerGuide"
import { AppointmentBlock } from "./AppointmentBlock"

export { HOUR_PX }

interface AgendaTimeGridProps {
    days: string[]
    today: string
    items: AppointmentDto[]
    showResponsible: boolean
    onOpen: (item: AppointmentDto) => void
    /** Clique num horário vazio: agenda ali. */
    onCreateAt: (data: string, inicio: string) => void
    onReschedule: (item: AppointmentDto, slot: { data: string; inicio: string; fim: string }) => void
}

function DayColumn({ day, children, onCreateAt }: { day: string; children: React.ReactNode; onCreateAt: (data: string, inicio: string) => void }) {
    const { setNodeRef, isOver } = useDroppable({ id: day })
    const click = (event: MouseEvent<HTMLDivElement>) => {
        if (event.target !== event.currentTarget) return
        onCreateAt(day, slotAt(event.nativeEvent.offsetY, HOUR_PX))
    }
    return (
        <div ref={setNodeRef} onClick={click} className={cn("relative border-l transition-colors", isOver && "bg-primary/5")} style={{ height: GRID_HEIGHT }} data-testid={`agenda-day-${day}`}>
            {HOURS.map((hour) => (
                <div key={hour} className="pointer-events-none border-b border-dashed border-border/60" style={{ height: HOUR_PX }} />
            ))}
            <AgendaNowIndicator day={day} />
            <div className="pointer-events-none absolute inset-0 [&>*]:pointer-events-auto">{children}</div>
        </div>
    )
}

/**
 * Grade de horas da Agenda (Dia ou Semana): compromissos posicionados por horário, lado a lado quando
 * se sobrepõem. Arrastar (vertical: horário; para outra coluna: dia) reagenda, de 15 em 15 minutos e
 * mantendo a duração; a borda inferior do bloco ajusta só o fim. Clique num horário vazio agenda ali.
 * Linha guia na altura do mouse e o segmento de "agora" na coluna de hoje.
 */
export function AgendaTimeGrid({ days, today, items, showResponsible, onOpen, onCreateAt, onReschedule }: AgendaTimeGridProps) {
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor))
    const [instantId, setInstantId] = useState<string | null>(null)
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const scrollRef = useRef<HTMLDivElement | null>(null)
    const bodyRef = useRef<HTMLDivElement | null>(null)
    const gutterRef = useRef<HTMLDivElement | null>(null)
    const byDay = useMemo(() => {
        const map = new Map<string, AppointmentDto[]>(days.map((day) => [day, []]))
        for (const item of items) map.get(item.data)?.push(item)
        return map
    }, [days, items])

    const dragEnd = ({ active, over, delta }: DragEndEvent) => {
        const item = (active.data.current as { item?: AppointmentDto } | undefined)?.item
        if (!item) return
        const data = typeof over?.id === "string" ? over.id : item.data
        const slot = shiftedSlot(item.inicio, item.fim, (delta.y / HOUR_PX) * 60)
        if (data === item.data && slot.inicio === item.inicio) return
        // O bloco já está onde foi solto: a posição nova entra sem animação; uma reversão posterior anima.
        setInstantId(item.id)
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => setInstantId(null), 80)
        onReschedule(item, { data, ...slot })
    }

    const resize = (item: AppointmentDto, fim: string) => onReschedule(item, { data: item.data, inicio: item.inicio, fim })

    return (
        <DndContext sensors={sensors} onDragEnd={dragEnd}>
            <div className="overflow-x-auto">
                <div style={{ minWidth: days.length > 1 ? 840 : 320 }}>
                    <div className="sticky top-0 z-40 grid border-b bg-card" style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }}>
                        <span />
                        {days.map((day) => (
                            <span key={day} className={cn("border-l px-2 py-2 text-xs font-semibold capitalize", day === today && "text-primary")}>
                                {weekdayLabel(day)}
                            </span>
                        ))}
                    </div>
                    <div ref={scrollRef} className="max-h-[70vh] overflow-y-auto">
                        <div ref={bodyRef} className="relative grid" style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }}>
                            <AgendaPointerGuide scrollRef={scrollRef} bodyRef={bodyRef} gutterRef={gutterRef} />
                            <div ref={gutterRef} className="relative" style={{ height: GRID_HEIGHT }} aria-hidden>
                                {HOURS.map((hour) => (
                                    <span key={hour} className="absolute right-2 -translate-y-1/2 text-[10px] text-muted-foreground tabular-nums" style={{ top: (hour - AGENDA_START_HOUR) * HOUR_PX }}>
                                        {hour > AGENDA_START_HOUR ? `${hour}h` : ""}
                                    </span>
                                ))}
                            </div>
                            {days.map((day) => {
                                const dayItems = byDay.get(day) ?? []
                                const layout = layoutDay(dayItems)
                                return (
                                    <DayColumn key={day} day={day} onCreateAt={onCreateAt}>
                                        {dayItems.map((item) => {
                                            const place = layout.get(item.id) ?? { lane: 0, lanes: 1 }
                                            return (
                                                <AppointmentBlock
                                                    key={item.id}
                                                    item={item}
                                                    top={topOf(item.inicio)}
                                                    height={heightOf(item.inicio, item.fim)}
                                                    lane={place.lane}
                                                    lanes={place.lanes}
                                                    instant={instantId === item.id}
                                                    showResponsible={showResponsible}
                                                    onOpen={onOpen}
                                                    onResize={resize}
                                                />
                                            )
                                        })}
                                    </DayColumn>
                                )
                            })}
                        </div>
                    </div>
                </div>
            </div>
        </DndContext>
    )
}
