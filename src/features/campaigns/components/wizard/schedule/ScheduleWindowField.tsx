"use client"

import { useId } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { format } from "date-fns"
import { CalendarClock, ChevronDown } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Calendar } from "@/components/crm/calendar"
import { TimeSlotList, minutesToTime, timeToMinutes } from "@/components/crm/time-slot-list"
import { cn } from "@/lib/utils"
import { FieldMessage } from "@/components/crm/field"
import { weekdayShort } from "./plan/plan-format"

/** Horário comercial do plano de envio (`schedule-plan.ts`) e passo dos horários. */
export const BUSINESS_START = "08:00"
export const BUSINESS_END = "18:00"
export const TIME_STEP = 30

export interface ScheduleWindowValue {
    /** `yyyy-MM-dd` (Brasília) ou vazio. */
    data: string
    de: string
    ate: string
}

interface ScheduleWindowFieldProps {
    value: ScheduleWindowValue
    onChange: (value: ScheduleWindowValue) => void
    open: boolean
    onOpenChange: (open: boolean) => void
    disabled?: boolean
    /** Campanha em andamento (#293): a data de início não muda, só os horários da janela. */
    dateLocked?: boolean
    errors?: { data?: string; de?: string; ate?: string }
    /** Período da campanha (`yyyy-MM-dd`): o início dos envios fica dentro dele. */
    periodo?: { inicio: string | null; fim: string | null }
}

const parseDay = (iso: string) => (iso ? new Date(`${iso}T12:00:00`) : undefined)

/** Resumo do campo fechado: "Seg, 06/10/2026 · 08:30 – 17:30". */
export function scheduleWindowSummary({ data, de, ate }: ScheduleWindowValue): string | null {
    const day = parseDay(data)
    if (!day) return null
    const weekday = weekdayShort(day)
    return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${format(day, "dd/MM/yyyy")} · ${de} – ${ate}`
}

/** Novo início: se passar do fim, o fim avança para o próximo horário válido. */
export function withStart(value: ScheduleWindowValue, de: string): ScheduleWindowValue {
    if (timeToMinutes(de) < timeToMinutes(value.ate)) return { ...value, de }
    return { ...value, de, ate: minutesToTime(Math.min(timeToMinutes(de) + TIME_STEP, timeToMinutes(BUSINESS_END))) }
}

/**
 * "Início e janela" da etapa Agenda: um campo só que expande no próprio formulário com o
 * calendário (dias úteis a partir de hoje) e os horários de início e fim (30 min, 08:00–18:00).
 */
export function ScheduleWindowField({ value, onChange, open, onOpenChange, disabled, dateLocked = false, errors, periodo }: ScheduleWindowFieldProps) {
    const reduceMotion = useReducedMotion()
    const panelId = useId()
    const summary = scheduleWindowSummary(value)
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const periodStart = parseDay(periodo?.inicio ?? "")
    const periodEnd = parseDay(periodo?.fim ?? "")
    const first = periodStart && periodStart > today ? periodStart : today
    const hasError = Boolean(errors?.data || errors?.de || errors?.ate)

    return (
        <div
            className="space-y-1.5"
            onKeyDown={(event) => {
                if (event.key === "Escape" && open) {
                    event.stopPropagation()
                    onOpenChange(false)
                }
            }}
        >
            <div className={cn("overflow-hidden rounded-md border bg-background transition-colors", open && "border-primary/60 shadow-sm", hasError && "border-destructive")}>
                <button
                    type="button"
                    id="agenda-inicio"
                    aria-expanded={open}
                    aria-controls={panelId}
                    disabled={disabled}
                    onClick={() => onOpenChange(!open)}
                    className="flex h-10 w-full items-center gap-2 px-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                >
                    <CalendarClock className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                    <span className={cn("flex-1 truncate tabular-nums", !summary && "text-muted-foreground")}>{summary ?? "Escolha a data de início"}</span>
                    <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: reduceMotion ? 0 : 0.2 }} className="text-muted-foreground">
                        <ChevronDown className="h-4 w-4" aria-hidden />
                    </motion.span>
                </button>

                <AnimatePresence initial={false}>
                    {open && !disabled && (
                        <motion.div
                            id={panelId}
                            key="panel"
                            initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={reduceMotion ? undefined : { height: 0, opacity: 0 }}
                            transition={{ duration: 0.2, ease: "easeOut" }}
                            className="overflow-hidden border-t"
                        >
                            <div className={cn("grid gap-4 p-3", !dateLocked && "md:grid-cols-[auto_minmax(0,1fr)]")}>
                                {!dateLocked && (
                                <Calendar
                                    mode="single"
                                    className="p-0"
                                    selected={parseDay(value.data)}
                                    defaultMonth={parseDay(value.data) ?? first}
                                    startMonth={today}
                                    disabled={[{ before: first }, ...(periodEnd ? [{ after: periodEnd }] : []), { dayOfWeek: [0, 6] }]}
                                    onSelect={(date) => date && onChange({ ...value, data: format(date, "yyyy-MM-dd") })}
                                />
                                )}
                                <div className="grid min-w-0 grid-cols-2 gap-3">
                                    <TimeColumn label="Início" value={value.de} onChange={(de) => onChange(withStart(value, de))} min={BUSINESS_START} max={minutesToTime(timeToMinutes(BUSINESS_END) - TIME_STEP)} />
                                    <TimeColumn
                                        label="Fim"
                                        value={value.ate}
                                        onChange={(ate) => onChange({ ...value, ate })}
                                        min={minutesToTime(timeToMinutes(BUSINESS_START) + TIME_STEP)}
                                        max={BUSINESS_END}
                                        isDisabled={(slot) => timeToMinutes(slot) <= timeToMinutes(value.de)}
                                    />
                                </div>
                            </div>
                            <div className="flex items-center justify-between gap-3 border-t bg-muted/30 px-3 py-2">
                                <p className="text-xs text-muted-foreground">
                                    {dateLocked ? "A data de início dos envios não muda numa campanha em andamento. " : `Dias úteis${periodEnd ? " dentro do período da campanha" : ""}, `}no horário comercial (08:00–18:00).
                                </p>
                                <Button appearance="primary" size="sm" iconBefore="check" onClick={() => onOpenChange(false)}>
                                    Concluir
                                </Button>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
            <FieldMessage message={errors?.data ?? errors?.de ?? errors?.ate} />
        </div>
    )
}

function TimeColumn({ label, ...list }: { label: string } & React.ComponentProps<typeof TimeSlotList>) {
    const labelId = useId()
    return (
        <div className="min-w-0 space-y-1.5">
            <span id={labelId} className="text-xs font-medium text-muted-foreground">
                {label}
            </span>
            <TimeSlotList {...list} aria-labelledby={labelId} className="max-h-[264px]" />
        </div>
    )
}
