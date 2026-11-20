import type { ReactNode } from "react"
import { motion } from "framer-motion"
import { Check } from "lucide-react"
import { cn } from "@/lib/utils"

interface ToggleChipProps {
    active: boolean
    onToggle: () => void
    disabled?: boolean
    children: ReactNode
    className?: string
    /** Marcador fixo à esquerda (ex.: o ponto da situação); com ele, o ✓ de ativo não aparece. */
    indicator?: ReactNode
}

/** Chip alternável (aria-pressed) para poucas opções fixas (ex.: etapas do funil), no tamanho dos campos. */
export function ToggleChip({ active, onToggle, disabled, children, className, indicator }: ToggleChipProps) {
    return (
        <button
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={onToggle}
            className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                active ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                className,
            )}
        >
            {indicator}
            {active && !indicator && (
                <motion.span initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.15 }} className="flex">
                    <Check className="h-3.5 w-3.5" aria-hidden />
                </motion.span>
            )}
            {children}
        </button>
    )
}

export function toggleIn<T>(list: readonly T[] | undefined, value: T): T[] {
    const current = list ?? []
    return current.includes(value) ? current.filter((item) => item !== value) : [...current, value]
}

