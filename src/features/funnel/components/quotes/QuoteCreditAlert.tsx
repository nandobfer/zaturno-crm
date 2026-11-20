"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { fadeUp } from "@/components/motion/presets"
import type { QuoteCreditAlert as QuoteCreditAlertValue } from "../../types"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** Texto do alerta de crédito (MSG-023, MSG-024, MSG-025, MSG-032). */
export function creditAlertText(alert: QuoteCreditAlertValue): string {
    if (alert.tipo === "sem_limite") return "Sem limite · venda à vista."
    if (alert.tipo === "nao_informado") return "Limite não informado · depende de análise."
    if (alert.excedente !== null && alert.limite !== null) return `${brl(alert.excedente)} acima do limite de crédito (${brl(alert.limite)}).`
    return "Acima do limite de crédito do cliente. Confirme a forma de pagamento antes de prometer prazo."
}

/** Alerta de limite de crédito (RN-013): informa, nunca bloqueia. */
export function QuoteCreditAlert({ alert, compact = false }: { alert: QuoteCreditAlertValue | null | undefined; compact?: boolean }) {
    return (
        <AnimatePresence initial={false}>
            {alert && (
                <motion.div key={alert.tipo} variants={fadeUp} initial="hidden" animate="visible" exit="exit">
                    {compact ? (
                        <p role="status" className={alert.tipo === "acima" ? "text-xs font-medium text-amber-700 dark:text-amber-300" : "text-xs text-muted-foreground"}>
                            {creditAlertText(alert)}
                        </p>
                    ) : (
                        <Alert variant={alert.tipo === "acima" ? "warning" : "info"} className="py-2.5">
                            <AlertDescription className="text-xs">{creditAlertText(alert)}</AlertDescription>
                        </Alert>
                    )}
                </motion.div>
            )}
        </AnimatePresence>
    )
}
