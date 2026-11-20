"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { DayPicker } from "react-day-picker"
import { ptBR } from "date-fns/locale"

import { cn } from "@/lib/zaturno/utils"
import { buttonVariants } from "@/components/zaturno/button"

import "react-day-picker/style.css"

export type CalendarProps = React.ComponentProps<typeof DayPicker>

export function Calendar({
    className,
    classNames,
    showOutsideDays = true,
    fixedWeeks = true,
    ...props
}: CalendarProps) {
    return (
        <DayPicker
            locale={ptBR}
            showOutsideDays={showOutsideDays}
            fixedWeeks={fixedWeeks}
            className={cn("p-3", className)}
            classNames={{
                months: "relative flex flex-col sm:flex-row gap-2",
                month: "flex flex-col gap-3",
                month_caption: "flex h-9 items-center justify-center",
                caption_label: "text-sm font-medium capitalize",
                nav: "pointer-events-none absolute top-0 left-0 right-0 z-30 flex h-9 items-center justify-between px-1",
                button_previous:
                    "pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-md text-subtlest hover:bg-neutral-subtle-hovered hover:text-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-subtlest",
                button_next:
                    "pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-md text-subtlest hover:bg-neutral-subtle-hovered hover:text-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-subtlest",
                month_grid: "w-full border-collapse",
                weekdays: "flex",
                weekday: "text-subtlest rounded-md w-8 font-normal text-[0.7rem] uppercase",
                week: "flex w-full mt-1",
                day: "relative h-8 w-8 text-center text-sm p-0 focus-within:relative focus-within:z-20",
                day_button: cn(
                    buttonVariants({ appearance: "subtle" }),
                    "h-8 w-8 p-0 font-normal aria-selected:opacity-100",
                ),
                range_start: "day-range-start",
                range_end: "day-range-end",
                selected:
                    // Cor da empresa (token `brand-bold`), nunca fixa.
                    "[&>button]:bg-brand-bold [&>button]:text-inverse [&>button]:hover:bg-brand-bold-hovered [&>button]:hover:text-inverse [&>button]:focus:bg-brand-bold-hovered [&>button]:focus:text-inverse",
                today: "[&>button]:bg-neutral-subtle-hovered [&>button]:text-default",
                outside:
                    "day-outside text-subtlest aria-selected:bg-neutral/50 aria-selected:text-subtlest",
                disabled: "text-subtlest opacity-40 line-through",
                range_middle:
                    "aria-selected:bg-neutral-subtle-hovered aria-selected:text-default",
                hidden: "invisible",
                ...classNames,
            }}
            components={{
                Chevron: ({ orientation }) =>
                    orientation === "left" ? (
                        <ChevronLeft className="h-4 w-4" />
                    ) : (
                        <ChevronRight className="h-4 w-4" />
                    ),
            }}
            {...props}
        />
    )
}
Calendar.displayName = "Calendar"
