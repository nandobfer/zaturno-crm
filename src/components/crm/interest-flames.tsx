"use client"

import { useState } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { Flame } from "lucide-react"
import { cn } from "@/lib/zaturno/utils"

/** Significado de cada nível de interesse 0–5 (FR-029). */
export const INTEREST_LABELS = ["sem interesse", "respondeu", "perguntou sobre produto", "informou necessidade", "pediu preço ou tem cotação", "cotação com quantidade e prazo"] as const

const SIZES = {
    sm: { icon: "h-3 w-3", button: "p-0.5", gap: "gap-0.5" },
    md: { icon: "h-5 w-5", button: "p-1", gap: "gap-1" },
} as const

interface InterestFlamesProps {
    value: number
    /** Com `onChange`, cada chama vira um botão; clicar na chama do nível atual baixa um nível. */
    onChange?: (value: number) => void
    size?: keyof typeof SIZES
    disabled?: boolean
    className?: string
    "aria-labelledby"?: string
}

/** Nível de interesse 0–5 em "foguinhos" (como no protótipo), com prévia ao passar o mouse. */
export function InterestFlames({ value, onChange, size = "sm", disabled = false, className, "aria-labelledby": labelledBy }: InterestFlamesProps) {
    const [hover, setHover] = useState<number | null>(null)
    const reduceMotion = useReducedMotion()
    const sizes = SIZES[size]
    const interactive = Boolean(onChange) && !disabled
    const shown = interactive && hover !== null ? hover : value

    return (
        <span
            className={cn("inline-flex items-center", sizes.gap, disabled && "opacity-60", className)}
            role={onChange ? "group" : "img"}
            aria-label={labelledBy ? undefined : `Interesse ${value} de 5: ${INTEREST_LABELS[value] ?? ""}`}
            aria-labelledby={labelledBy}
            onMouseLeave={() => setHover(null)}
        >
            {Array.from({ length: 5 }, (_, index) => {
                const active = index < shown
                const icon = (
                    <motion.span
                        className="flex"
                        initial={false}
                        animate={{ scale: active && !reduceMotion ? [1, 1.25, 1] : 1 }}
                        transition={{ duration: 0.2 }}
                    >
                        <Flame
                            className={cn(sizes.icon, "transition-colors", active ? "fill-current text-accent-orange" : "text-subtlest/40", interactive && hover !== null && index < hover && index >= value && "opacity-60")}
                            aria-hidden
                        />
                    </motion.span>
                )
                if (!onChange) return <span key={index}>{icon}</span>
                return (
                    <button
                        key={index}
                        type="button"
                        disabled={disabled}
                        className={cn(
                            "rounded-sm hover:bg-accent-orange-subtler focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused disabled:cursor-not-allowed disabled:hover:bg-transparent",
                            sizes.button,
                        )}
                        aria-label={`Definir interesse ${index + 1}`}
                        aria-pressed={index < value}
                        onMouseEnter={() => setHover(index + 1)}
                        onFocus={() => setHover(index + 1)}
                        onBlur={() => setHover(null)}
                        onClick={(event) => {
                            event.stopPropagation()
                            onChange(index + 1 === value ? index : index + 1)
                        }}
                    >
                        {icon}
                    </button>
                )
            })}
        </span>
    )
}
