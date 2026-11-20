"use client"

import { useMemo, useRef, useState, type MouseEvent } from "react"
import { DndContext, PointerSensor, KeyboardSensor, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { cn } from "@/lib/utils"
import { AGENDA_END_HOUR, AGENDA_START_HOUR } from "../constants"
import type { AppointmentDto } from "../types"
import { minutesOf } from "../utils/brasilia-time"
import { weekdayLabel } from "../utils/format"
import { layoutDay, shiftedSlot, slotAt } from "../utils/layout"
import { AppointmentBlock } from "./AppointmentBlock"

export const HOUR_PX = 48
const HOURS = Array.from({ length: AGENDA_END_HOUR - AGENDA_START_HOUR }, (_, index) => AGENDA_START_HOUR + index)
const GRID_HEIGHT = HOURS.length * HOUR_PX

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

const topOf = (time: string) => ((minutesOf(time) - AGENDA_START_HOUR * 60) / 60) * HOUR_PX
const heightOf = (inicio: string, fim: string) => Math.max(20, ((minutesOf(fim) - minutesOf(inicio)) / 60) * HOUR_PX)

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
            <div className="pointer-events-none absolute inset-0 [&>*]:pointer-events-auto">{children}</div>
        </div>
    )
}

/**
 * Grade de horas da Agenda (Dia ou Semana): compromissos posicionados por horário, lado a lado quando
 * se sobrepõem. Arrastar (vertical: horário; para outra coluna: dia) reagenda, de 15 em 15 minutos e
 * mantendo a duração. Clique num horário vazio agenda ali.
 */
export function AgendaTimeGrid({ days, today, items, showResponsible, onOpen, onCreateAt, onReschedule }: AgendaTimeGridProps) {
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor))
    const [instantId, setInstantId] = useState<string | null>(null)
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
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
                    <div className="max-h-[70vh] overflow-y-auto">
                        <div className="grid" style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }}>
                            <div className="relative" style={{ height: GRID_HEIGHT }} aria-hidden>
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
