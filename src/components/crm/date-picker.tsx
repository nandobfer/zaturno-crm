"use client"

import * as React from "react"
import { format, isValid, parse } from "date-fns"
import { Calendar as CalendarIcon } from "lucide-react"
import type { Matcher } from "react-day-picker"

import { Calendar } from "@/components/crm/calendar"
import { Popover } from "@/components/zaturno/popover"
import { fieldBoxVariants } from "@/components/zaturno/text-field"
import { useFieldControl } from "@/components/crm/field"
import { cn } from "@/lib/zaturno/utils"

export interface DatePickerProps {
    value: string
    onChange: (value: string) => void
    disabled?: Matcher | Matcher[]
    fromDate?: Date
    toDate?: Date
    placeholder?: string
    id?: string
    className?: string
    inputDisabled?: boolean
    "aria-invalid"?: React.AriaAttributes["aria-invalid"]
    "aria-describedby"?: string
}

function parseValue(value: string): Date | undefined {
    if (!value) return undefined
    const parsed = parse(value, "yyyy-MM-dd", new Date())
    return isValid(parsed) ? parsed : undefined
}

export function DatePicker({
    value,
    onChange,
    disabled,
    fromDate,
    toDate,
    placeholder = "Selecionar data",
    id,
    className,
    inputDisabled,
    ...aria
}: DatePickerProps) {
    const control = useFieldControl({ id, ...aria })
    const [open, setOpen] = React.useState(false)
    const selected = parseValue(value)
    const display = selected ? format(selected, "dd/MM/yyyy") : placeholder

    return (
        <Popover
            open={open}
            onOpenChange={setOpen}
            title="Escolher data"
            isTitleHidden
            width="auto"
            className="p-100"
            trigger={
                <button
                    {...control}
                    type="button"
                    disabled={inputDisabled}
                    data-invalid={control["aria-invalid"] === true || control["aria-invalid"] === "true" || undefined}
                    className={cn(
                        fieldBoxVariants({ size: "md" }),
                        "justify-start truncate text-left disabled:cursor-not-allowed disabled:opacity-50",
                        !selected && "text-subtlest",
                        className,
                    )}
                >
                    <CalendarIcon className="size-icon-sm shrink-0 text-icon-subtle" aria-hidden />
                    <span className="truncate">{display}</span>
                </button>
            }
        >
            <Calendar
                mode="single"
                selected={selected}
                defaultMonth={selected ?? fromDate}
                startMonth={fromDate}
                endMonth={toDate}
                disabled={disabled}
                className="p-0"
                onSelect={(date) => {
                    if (!date) return
                    onChange(format(date, "yyyy-MM-dd"))
                    setOpen(false)
                }}
            />
        </Popover>
    )
}
