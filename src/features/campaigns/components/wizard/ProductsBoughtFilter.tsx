"use client"

import { AnimatePresence, motion } from "framer-motion"
import { X } from "lucide-react"
import { TextField } from "@/components/zaturno/text-field"
import { ProductPicker } from "@/features/offers/components/form/ProductPicker"
import { useProductOptions } from "@/features/products/hooks/useProducts"
import type { SegmentInput } from "../../schemas"

type Value = SegmentInput["filtros"]["produtosComprados"]

const DEFAULT_MONTHS = 6

/** "Comprou o produto nos últimos N meses": as compras vêm das conversões (cotação aceita). */
export function ProductsBoughtFilter({ value, onChange, disabled }: { value: Value; onChange: (next: Value) => void; disabled?: boolean }) {
    const ids = value?.productIds ?? []
    const names = useProductOptions("", ids, ids.length > 0)
    const locked = Boolean(disabled)
    const meses = value?.meses ?? DEFAULT_MONTHS
    const set = (productIds: string[], months = meses) => onChange(productIds.length ? { productIds, meses: months } : null)

    return (
        <div className="space-y-1.5">
            <span className="text-sm font-medium leading-none" id="segment-bought">
                Comprou o produto
            </span>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-labelledby="segment-bought">
                <AnimatePresence initial={false}>
                    {ids.map((id) => {
                        const product = names.data?.find((item) => item.id === id)
                        return (
                            <motion.span key={id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs text-primary">
                                {product?.nome ?? "…"}
                                {!disabled && (
                                    <button type="button" aria-label={`Remover ${product?.nome ?? "produto"}`} onClick={() => set(ids.filter((item) => item !== id))}>
                                        <X className="h-3 w-3" aria-hidden />
                                    </button>
                                )}
                            </motion.span>
                        )
                    })}
                </AnimatePresence>
                <ProductPicker selected={new Set(ids)} onPick={(product) => set([...ids, product.id])} disabled={locked || ids.length >= 50} triggerLabel="Escolher produto" inactiveReason="Produto inativo" />
            </div>
            <AnimatePresence initial={false}>
                {ids.length > 0 && (
                    <motion.div key="months" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="space-y-1 overflow-hidden pt-1">
                        <TextField id="segment-bought-months" label="Nos últimos (meses, de 1 a 24)" type="number" min={1} max={24} value={meses} disabled={locked} onChange={(event) => set(ids, Math.min(24, Math.max(1, Number(event.target.value) || 1)))} />
                    </motion.div>
                )}
            </AnimatePresence>
            <p className="text-xs text-muted-foreground">Pelo histórico de compras guardado no CRM (itens das cotações aceitas na conversão).</p>
        </div>
    )
}
