"use client"

import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import type { QuoteCreditAlert as QuoteCreditAlertValue } from "../../types"
import { QuoteCreditAlert } from "./QuoteCreditAlert"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** Rodapé do editor: total e economia calculados (RN-007) e o alerta de crédito (RN-013). */
export function QuoteSummary({ total, economia, credit }: { total: number; economia: number; credit: QuoteCreditAlertValue | null | undefined }) {
    return (
        <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm">
                Total: <AnimatedNumber value={total} formatter={brl} className="font-mono font-semibold" />
            </p>
            {economia > 0.009 && (
                <p className="text-xs text-emerald-700 dark:text-emerald-300">
                    Economia com ofertas: <AnimatedNumber value={economia} formatter={brl} className="font-mono" />
                </p>
            )}
            <QuoteCreditAlert alert={credit} compact />
        </div>
    )
}
