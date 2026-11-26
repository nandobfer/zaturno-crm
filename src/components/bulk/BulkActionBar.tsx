"use client"

import type { ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Users, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"

interface BulkActionBarProps {
    count: number
    /** Rótulo da contagem: "lead selecionado" / "leads selecionados". */
    label: { singular: string; plural: string }
    ariaLabel: string
    onClear: () => void
    /** Ações extras ao lado da contagem (ex.: "Selecionar todas"). */
    extra?: ReactNode
    /** Abaixo da linha principal (ex.: progresso do processamento). */
    footer?: ReactNode
    clearDisabled?: boolean
    /** Controles da ação (seletor de destino + botão de aplicar). */
    children: ReactNode
}

/** Espaço que o conteúdo reserva no fim enquanto a barra flutuante está aberta (cabe a barra em duas linhas). */
export const BULK_BAR_CLEARANCE = "pb-24"

/**
 * Barra FIXA de ação em lote no rodapé (funil e atendimento): entra e sai com
 * animação quando há itens selecionados; a contagem muda animada. A largura acompanha o conteúdo
 * (centralizada, nunca além da tela) e muda animada; em telas estreitas as ações descem para uma
 * segunda linha dentro da barra, sem vazar.
 */
export function BulkActionBar({ count, label, ariaLabel, onClear, extra, footer, clearDisabled, children }: BulkActionBarProps) {
    const reduceMotion = useReducedMotion()
    return (
        <AnimatePresence>
            {count > 0 && (
                <motion.div
                    role="region"
                    aria-label={ariaLabel}
                    layout={!reduceMotion}
                    initial={{ y: reduceMotion ? 0 : 80, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: reduceMotion ? 0 : 80, opacity: 0 }}
                    transition={{ duration: 0.25, ease: "easeOut", layout: { duration: 0.2, ease: "easeOut" } }}
                    style={{ borderRadius: 12 }}
                    // App instalado (ZC-49): os 16px contam a partir da barra de gestos, não da borda da tela.
                    className="fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto w-fit max-w-[calc(100vw-2rem)] border bg-foreground px-4 py-2.5 text-background shadow-2xl"
                >
                    <motion.div layout={reduceMotion ? false : "position"} className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-sm font-semibold">
                            <Users className="h-4 w-4" aria-hidden />
                            <span>
                                <AnimatedNumber value={count} className="tabular-nums" /> {count === 1 ? label.singular : label.plural}
                            </span>
                        </span>
                        {extra && <span className="shrink-0 whitespace-nowrap">{extra}</span>}
                        <div className="ml-auto flex flex-wrap items-center justify-end gap-2 [&>*]:shrink-0 [&>*]:whitespace-nowrap" data-testid="bulk-bar-actions">
                            {children}
                            <Button size="icon" variant="ghost" className="h-8 w-8 text-background hover:bg-background/10" onClick={onClear} disabled={clearDisabled} aria-label="Limpar seleção">
                                <X className="h-4 w-4" />
                            </Button>
                        </div>
                    </motion.div>
                    {footer}
                </motion.div>
            )}
        </AnimatePresence>
    )
}
