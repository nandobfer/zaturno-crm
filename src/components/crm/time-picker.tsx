"use client"

import { useState } from "react"
import { Clock } from "lucide-react"
import { Popover } from "@/components/zaturno/popover"
import { fieldBoxVariants } from "@/components/zaturno/text-field"
import { TimeSlotList, type TimeSlotListProps } from "@/components/crm/time-slot-list"
import { useFieldControl } from "@/components/crm/field"
import { cn } from "@/lib/zaturno/utils"

export interface TimePickerProps extends Omit<TimeSlotListProps, "className"> {
    id?: string
    placeholder?: string
    className?: string
    "aria-invalid"?: boolean
    "aria-describedby"?: string
}

/**
 * Seletor de horário do CRM, no mesmo desenho do `DatePicker` (botão + popover com `TimeSlotList`).
 * Use no lugar de `<input type="time">`.
 */
export function TimePicker({ id, value, onChange, placeholder = "Selecionar horário", disabled, className, "aria-invalid": ariaInvalid, "aria-describedby": ariaDescribedBy, ...list }: TimePickerProps) {
    const [open, setOpen] = useState(false)
    const control = useFieldControl({ id, "aria-invalid": ariaInvalid, "aria-describedby": ariaDescribedBy })
    return (
        <Popover
            open={open}
            onOpenChange={setOpen}
            title="Escolher horário"
            isTitleHidden
            width="9rem"
            className="p-100"
            trigger={
                <button
                    {...control}
                    type="button"
                    disabled={disabled}
                    data-invalid={control["aria-invalid"] || undefined}
                    className={cn(
                        fieldBoxVariants({ size: "md" }),
                        "justify-start text-left tabular-nums disabled:cursor-not-allowed disabled:opacity-50",
                        !value && "text-subtlest",
                        className,
                    )}
                >
                    <Clock className="size-icon-sm shrink-0 text-icon-subtle" aria-hidden />
                    <span className="truncate">{value || placeholder}</span>
                </button>
            }
        >
            <TimeSlotList
                {...list}
                value={value}
                className="border-0"
                onChange={(next) => {
                    onChange(next)
                    setOpen(false)
                }}
            />
        </Popover>
    )
}
