"use client"

import type { ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { X } from "lucide-react"
import { cn } from "@/lib/zaturno/utils"

export interface ChipItem {
    value: string
    label: ReactNode
    /** Texto para o `aria-label` do botão de remover (quando `label` não é texto). */
    text?: string
}

interface ChipListProps {
    items: readonly ChipItem[]
    onRemove: (value: string) => void
    disabled?: boolean
    className?: string
    "aria-label"?: string
}

/** Visual do chip (borda, fundo e texto da marca), o mesmo no `ChipList` e no `ChipBadges`; o padding fica em cada um. */
export const CHIP_CLASS = "inline-flex max-w-full items-center gap-1 rounded-full border border-brand/25 bg-brand-bold/10 text-xs font-medium text-brand"

/**
 * Chips dos valores escolhidos, cada um com "X" para remover (usado por `MultiAutocomplete` e
 * `ChipInput`). Entrada e saída animadas.
 */
export function ChipList({ items, onRemove, disabled, className, "aria-label": ariaLabel }: ChipListProps) {
    if (items.length === 0) return null
    return (
        <ul aria-label={ariaLabel} className={cn("flex flex-wrap gap-1.5", className)}>
            <AnimatePresence initial={false}>
                {items.map((item) => (
                    <motion.li
                        key={item.value}
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        transition={{ duration: 0.15 }}
                        className={cn(CHIP_CLASS, "py-0.5 pl-2.5 pr-1")}
                    >
                        <span className="truncate">{item.label}</span>
                        {!disabled && (
                            <button
                                type="button"
                                onClick={() => onRemove(item.value)}
                                aria-label={`Remover ${item.text ?? (typeof item.label === "string" ? item.label : item.value)}`}
                                className="rounded-full p-0.5 transition-colors hover:bg-brand-bold/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focused"
                            >
                                <X className="h-3 w-3" aria-hidden />
                            </button>
                        )}
                    </motion.li>
                ))}
            </AnimatePresence>
        </ul>
    )
}

interface ChipBadgesProps {
    items: readonly string[]
    className?: string
    "aria-label"?: string
}

/**
 * Variante só de leitura do `ChipList`: o mesmo visual, sem o "X" e sem animação (aparece em listas
 * longas, como os cards do funil). O texto nunca é cortado: o que passa da largura quebra dentro do chip.
 */
export function ChipBadges({ items, className, "aria-label": ariaLabel }: ChipBadgesProps) {
    if (items.length === 0) return null
    return (
        <ul aria-label={ariaLabel} className={cn("flex flex-wrap gap-1.5", className)}>
            {items.map((item, index) => (
                <li key={`${item}-${index}`} className={cn(CHIP_CLASS, "whitespace-normal break-words px-2.5 py-0.5")}>
                    {item}
                </li>
            ))}
        </ul>
    )
}
