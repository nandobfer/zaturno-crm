"use client"

import { forwardRef } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { ChevronDown, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

interface SourcePickerTriggerProps {
    label: string
    /** Texto da origem atual ou `null` sem origem. */
    current: string | null
    icon?: LucideIcon
    placeholder: string
    open: boolean
    panelId: string
    disabled?: boolean
    onClick: () => void
}

/** Botão da variação padrão: ícone + origem atual (ou o placeholder) e a seta que gira ao abrir. */
export const SourcePickerTrigger = forwardRef<HTMLButtonElement, SourcePickerTriggerProps>(function SourcePickerTrigger(
    { label, current, icon: Icon, placeholder, open, panelId, disabled, onClick },
    ref,
) {
    const reduced = useReducedMotion()
    return (
        <button
            ref={ref}
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`Origem de ${label}: ${current ?? "não escolhida"}`}
            className={cn(
                "flex h-10 w-full items-center gap-2 rounded-md border bg-background px-3 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
                open && "border-primary",
                !current && "text-muted-foreground",
            )}
        >
            {Icon && <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
            <span className="min-w-0 flex-1 truncate">{current ?? placeholder}</span>
            <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: reduced ? 0 : 0.18 }} className="flex" aria-hidden>
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
            </motion.span>
        </button>
    )
})
