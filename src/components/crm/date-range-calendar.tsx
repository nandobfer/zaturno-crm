"use client"

import * as React from "react"
import { format, isBefore, isSameDay, isValid, parse, startOfDay } from "date-fns"
import type { DateRange } from "react-day-picker"
import { AnimatePresence, motion } from "framer-motion"
import { Calendar as CalendarIcon } from "lucide-react"
import { Popover } from "radix-ui"

import { Button } from "@/components/zaturno/button"
import { INVALID_CONTROL, useFieldControl } from "@/components/crm/field"
import { Calendar } from "@/components/crm/calendar"
import { cn } from "@/lib/zaturno/utils"

/**
 * Calendário de intervalo — cópia do `DeliveryDateRangePicker` do Smart Desk (dayjs → date-fns;
 * prévia na cor da empresa). 1º clique marca o início, 2º marca o fim e fecha; clicar antes do
 * início inverte as pontas. Valores `yyyy-MM-dd` (vazio = `""`).
 */

export interface DateRangeValue {
    startDate: string
    endDate: string
}

interface DateRangeCalendarProps {
    value: DateRangeValue
    onChange: (value: DateRangeValue) => void
    placeholder?: string
    className?: string
    /** Primeiro dia selecionável (ex.: hoje); antes dele os dias ficam desabilitados. */
    minDate?: Date
    disabled?: boolean
    id?: string
    "aria-invalid"?: boolean
    "aria-describedby"?: string
}

const ISO = "yyyy-MM-dd"

export function parseIsoDate(value: string): Date | undefined {
    if (!value) return undefined
    const parsed = parse(value, ISO, new Date())
    return isValid(parsed) ? parsed : undefined
}

export const toIsoDate = (value: Date): string => format(value, ISO)

const display = (value: string) => {
    const date = parseIsoDate(value)
    return date ? format(date, "dd/MM/yyyy") : value
}

export function formatRangeLabel(startDate: string, endDate: string, placeholder: string): string {
    if (!startDate && !endDate) return placeholder
    if (startDate && !endDate) return `Desde ${display(startDate)}`
    if (!startDate && endDate) return `Até ${display(endDate)}`
    return `${display(startDate)} - ${display(endDate)}`
}

function DateRangeCalendarImpl({ value, onChange, placeholder = "Selecionar período", className, minDate, disabled, id, "aria-invalid": ariaInvalid, "aria-describedby": ariaDescribedBy }: DateRangeCalendarProps) {
    const control = useFieldControl({ id, "aria-invalid": ariaInvalid, "aria-describedby": ariaDescribedBy })
    const [open, setOpen] = React.useState(false)
    const [hoveredDate, setHoveredDate] = React.useState<Date | undefined>(undefined)
    const selectedFrom = parseIsoDate(value.startDate)
    const selectedTo = parseIsoDate(value.endDate)
    const selected: DateRange | undefined = selectedFrom || selectedTo ? { from: selectedFrom, to: selectedTo } : undefined
    const previewRange = (() => {
        if (!selectedFrom || selectedTo || !hoveredDate) return null
        const start = startOfDay(selectedFrom)
        const hover = startOfDay(hoveredDate)
        if (isSameDay(hover, start)) return null
        return isBefore(hover, start) ? { from: hover, to: start } : { from: start, to: hover }
    })()
    const hasValue = Boolean(value.startDate || value.endDate)

    const isPreviewDate = (date: Date) => {
        if (!previewRange || !selectedFrom) return false
        const day = startOfDay(date)
        return !isSameDay(day, selectedFrom) && !isBefore(day, previewRange.from) && !isBefore(previewRange.to, day)
    }

    const handleDayClick = (date: Date) => {
        const clickedDate = toIsoDate(date)
        const start = value.endDate ? undefined : parseIsoDate(value.startDate)
        setHoveredDate(undefined)
        if (!start) {
            onChange({ startDate: clickedDate, endDate: "" })
            return
        }
        const next = isBefore(startOfDay(date), startOfDay(start))
            ? { startDate: clickedDate, endDate: toIsoDate(start) }
            : { startDate: value.startDate, endDate: clickedDate }
        onChange(next)
        setOpen(false)
    }

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>
                <Button
                    {...control}
                    type="button"
                    size="lg"
                    disabled={disabled}
                    className={cn("w-full justify-start truncate px-150 text-left font-normal [&>span]:min-w-0", INVALID_CONTROL, !hasValue && "text-subtlest", className)}
                >
                    <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                    <span className="truncate">{formatRangeLabel(value.startDate, value.endDate, placeholder)}</span>
                </Button>
            </Popover.Trigger>
            <AnimatePresence>
                {open && (
                    <Popover.Portal forceMount>
                        <Popover.Content forceMount asChild align="start" sideOffset={4} collisionPadding={8}>
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1, transition: { duration: 0.2, ease: [0, 0, 0.2, 1] } }}
                                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                                className="z-popover w-auto overflow-hidden rounded-md border border-default bg-surface-overlay text-default shadow-overlay outline-none"
                            >
                                <Calendar
                                    mode="range"
                                    selected={selected}
                                    defaultMonth={selected?.from ?? selected?.to ?? minDate}
                                    {...(minDate ? { disabled: { before: startOfDay(minDate) }, startMonth: startOfDay(minDate) } : {})}
                                    onDayClick={handleDayClick}
                                    onDayMouseEnter={(date) => {
                                        if (value.startDate && !value.endDate) setHoveredDate(date)
                                    }}
                                    onDayMouseLeave={() => setHoveredDate(undefined)}
                                    modifiers={{ rangePreview: isPreviewDate }}
                                    modifiersClassNames={{ rangePreview: "[&>button]:bg-brand-bold/20 [&>button]:text-default" }}
                                />
                            </motion.div>
                        </Popover.Content>
                    </Popover.Portal>
                )}
            </AnimatePresence>
        </Popover.Root>
    )
}

/** Memoizado como no Smart Desk: consumidores que re-renderizam não engolem cliques de navegação. */
export const DateRangeCalendar = React.memo(DateRangeCalendarImpl)
DateRangeCalendar.displayName = "DateRangeCalendar"
