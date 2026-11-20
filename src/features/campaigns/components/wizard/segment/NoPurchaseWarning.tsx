"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { AlertTriangle } from "lucide-react"
import type { SegmentInput } from "../../../schemas"
import { noPurchaseConflict } from "../../../utils/segment-filters"

interface NoPurchaseWarningProps {
    filtros: SegmentInput["filtros"]
    onRemove: () => void
    disabled?: boolean
}

/** Aviso de combinação sem efeito (#197): "Sem compra registrada" com filtros que exigem compra. */
export function NoPurchaseWarning({ filtros, onRemove, disabled }: NoPurchaseWarningProps) {
    const reduce = useReducedMotion()
    return (
        <AnimatePresence initial={false}>
            {noPurchaseConflict(filtros) && (
                <motion.div
                    key="sem-compra"
                    role="status"
                    initial={reduce ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={reduce ? undefined : { opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                >
                    <div className="flex items-start gap-3 rounded-md bg-warning p-4 text-sm text-foreground">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
                        <p>
                            Clientes <strong className="font-semibold">sem compra registrada</strong> não entram em filtros de período, faturamento ou produto comprado. Eles vão ficar de fora do público.{" "}
                            {!disabled && (
                                <button type="button" onClick={onRemove} className="font-medium text-primary underline underline-offset-2">
                                    Tirar “Sem compra registrada”
                                </button>
                            )}
                        </p>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
