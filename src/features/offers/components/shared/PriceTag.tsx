"use client"

import { AnimatePresence, motion } from "framer-motion"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { cn } from "@/lib/utils"
import { FREE_PRICE_LABEL, isFreePrice } from "@/features/products/price-label"

export const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

interface PriceTagProps {
    preco: number
    precoCheio?: number
    unidade?: string
    className?: string
    size?: "sm" | "md"
}

/** Preço final animado com o preço cheio riscado quando há desconto; R$ 0,00 aparece "Grátis" (ZC-35). */
export function PriceTag({ preco, precoCheio, unidade, className, size = "sm" }: PriceTagProps) {
    const discounted = precoCheio !== undefined && preco < precoCheio
    return (
        <span className={cn("inline-flex flex-wrap items-baseline justify-end gap-x-1.5 font-mono tabular-nums", className)}>
            <AnimatePresence initial={false}>
                {discounted && (
                    <motion.span
                        key="cheio"
                        initial={{ opacity: 0, x: 6 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 6 }}
                        transition={{ duration: 0.18 }}
                        className="text-[0.85em] text-muted-foreground line-through"
                    >
                        {brl(precoCheio)}
                    </motion.span>
                )}
            </AnimatePresence>
            <strong className={cn("font-semibold", size === "md" ? "text-lg" : "text-sm", discounted && "text-success")}>
                {isFreePrice(preco) ? FREE_PRICE_LABEL : <AnimatedNumber value={preco} formatter={brl} duration={0.3} />}
            </strong>
            {unidade && <span className="text-[0.85em] font-normal text-muted-foreground">/{unidade}</span>}
        </span>
    )
}
