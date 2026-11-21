"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Hourglass } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"

/**
 * Faixa "{n} clientes voltam ao Bolsão em breve" no topo da Minha carteira (issue #88): os clientes na
 * janela de aviso da Devolução ao Bolsão. "Ver os clientes" aplica o filtro "Perto de voltar ao Bolsão".
 */
export function ReturnWarningBanner({ total, active, onShow }: { total: number; active: boolean; onShow: () => void }) {
    return (
        <AnimatePresence initial={false}>
            {total > 0 && (
                <motion.div
                    key="return-warning"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                >
                    <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                        <Hourglass className="h-4 w-4 shrink-0" aria-hidden />
                        <span className="min-w-0 flex-1">
                            <AnimatedNumber value={total} className="font-semibold tabular-nums" /> {total === 1 ? "cliente volta" : "clientes voltam"} ao Bolsão em breve por falta de contato.
                        </span>
                        {!active && (
                            <Button size="sm" variant="outline" className="h-8 border-[var(--crm-border-warning)] bg-transparent" onClick={onShow}>
                                Ver os clientes
                            </Button>
                        )}
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
