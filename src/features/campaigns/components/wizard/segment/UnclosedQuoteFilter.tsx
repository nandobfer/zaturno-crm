"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { UnclosedQuoteFields } from "@/features/unclosed-quotes/components/UnclosedQuoteFields"
import type { SegmentInput } from "../../../schemas"
import { ToggleChip } from "../ToggleChip"

type Value = SegmentInput["filtros"]["cotacaoNaoFechada"]

interface UnclosedQuoteFilterProps {
    value: Value
    onChange: (value: Value) => void
    disabled?: boolean
}

/**
 * Grupo "Cotação não fechada" (GO-DEV-968): liga o filtro e abre os recortes. Ligado sem preencher nada traz
 * todos os clientes que receberam cotação e não fecharam, em qualquer data.
 */
export function UnclosedQuoteFilter({ value, onChange, disabled }: UnclosedQuoteFilterProps) {
    const reduce = useReducedMotion()
    const on = Boolean(value)
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
                <ToggleChip active={on} disabled={disabled} onToggle={() => onChange(on ? null : { periodo: null })}>
                    Só quem recebeu cotação e não fechou
                </ToggleChip>
                <span className="text-xs text-muted-foreground">Cotação enviada pelo WhatsApp, sozinha ou em proposta, que foi perdida ou venceu sem conversão.</span>
            </div>
            <AnimatePresence initial={false}>
                {value && (
                    <motion.div key="recortes" initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                        <UnclosedQuoteFields value={value} onChange={onChange} disabled={disabled} />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
