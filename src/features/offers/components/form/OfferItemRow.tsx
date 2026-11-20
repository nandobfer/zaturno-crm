"use client"

import { useState } from "react"
import { useFormContext, useWatch } from "react-hook-form"
import { motion } from "framer-motion"
import { AlertTriangle, MapPin } from "lucide-react"
import { IconButton } from "@/components/zaturno/button"
import { listItem } from "@/components/motion/presets"
import { FieldMessage } from "@/components/crm/field"
import { ProductThumb } from "@/features/products/components/ProductThumb"
import { StockStatusBadge } from "@/features/stock/components/StockStatusBadge"
import type { BranchStockWarning } from "@/features/stock/utils/branch-warning"
import type { OfferCondition } from "../../hooks/useOfferConditions"
import { isSimpleLines, type OfferLine } from "../../lines"
import type { OfferPeriod } from "../../pricing"
import type { OfferData } from "../../schemas"
import { linesShortSummary, linesSummary } from "../../utils/lines-label"
import { DiscountField } from "../shared/DiscountField"
import { OfferUfPrice } from "../shared/OfferUfPrice"
import { OfferItemLinesDialog } from "./OfferItemLinesDialog"
import { OfferUfPriceTable } from "./OfferUfPriceTable"
import type { ItemProductInfo } from "./OfferItemsEditor"

interface OfferItemRowProps {
    index: number
    product: ItemProductInfo | undefined
    ufs: string[] | null
    periodo: OfferPeriod
    conditions: readonly OfferCondition[]
    rotulos: Readonly<Record<string, string>>
    stockWarning: BranchStockWarning | null
    disabled?: boolean
    onRemove: () => void
}

/**
 * Um produto da oferta: no caso simples (só Todas as UFs, sem condições) o desconto fica na própria
 * linha, como antes; "Por UF e parcelas" abre a grade das linhas de preço (#267) e, com ela, a linha
 * mostra o resumo. O preço final é ao vivo nas UFs das filiais da oferta.
 */
export function OfferItemRow({ index, product, ufs, periodo, conditions, rotulos, stockWarning, disabled, onRemove }: OfferItemRowProps) {
    const {
        control,
        setValue,
        clearErrors,
        formState: { errors },
    } = useFormContext<OfferData>()
    const [editing, setEditing] = useState(false)
    const linhas = (useWatch({ control, name: `itens.${index}.linhas` }) ?? []) as OfferLine[]
    const simple = isSimpleLines(linhas)
    const error = errors.itens?.[index]?.linhas
    const message = error?.message ?? error?.root?.message ?? (Array.isArray(error) ? error.find(Boolean)?.desconto?.valor?.message : undefined)
    const apply = (next: OfferLine[]) => {
        clearErrors(`itens.${index}.linhas`)
        setValue(`itens.${index}.linhas`, next, { shouldDirty: true, shouldValidate: true })
    }
    const priced = Boolean(product && ufs)
    return (
        <motion.li layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" className="grid gap-3 rounded-md border p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,320px)_minmax(130px,210px)_auto] md:items-center">
            <div className="flex min-w-0 items-center gap-3">
                <ProductThumb url={product?.imagemUrl ?? null} className="h-10 w-10" />
                <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{product?.nome ?? "Produto"}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                        {product?.sku} · {product ? product.unidade : "—"}
                    </span>
                    {stockWarning && <StockStatusBadge situacao={stockWarning.selo} className="mt-0.5" />}
                    {product && !product.ativo && (
                        <span className="flex items-center gap-1 text-[11px] text-warning">
                            <AlertTriangle className="h-3 w-3" aria-hidden /> Produto inativo: fora das cotações
                        </span>
                    )}
                </span>
            </div>
            <div className="space-y-1">
                {simple ? (
                    <DiscountField
                        compact
                        value={linhas[0]!.desconto!}
                        onChange={(desconto) => apply([{ ...linhas[0]!, desconto }])}
                        prices={product && ufs ? { precosBase: product.precosBase, ufs, periodo } : null}
                        error={message}
                        disabled={disabled}
                    />
                ) : (
                    <>
                        {/* O resumo abre a grade das linhas de preço. */}
                        <button
                            type="button"
                            onClick={() => setEditing(true)}
                            disabled={!product}
                            title={linesSummary(linhas, rotulos)}
                            className="flex w-full items-center gap-2 rounded-md border border-dashed px-2.5 py-1.5 text-left text-sm hover:border-solid hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused"
                        >
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                            <span className="min-w-0 truncate">{linesShortSummary(linhas)}</span>
                            <span className="ml-auto shrink-0 text-xs text-muted-foreground">{disabled ? "Ver" : "Editar"}</span>
                        </button>
                        <FieldMessage message={message} />
                    </>
                )}
                {product && (
                    <OfferItemLinesDialog
                        open={editing}
                        onOpenChange={setEditing}
                        productName={product.nome}
                        value={linhas}
                        onApply={apply}
                        product={product}
                        ufs={ufs}
                        periodo={periodo}
                        conditions={conditions}
                        rotulos={rotulos}
                        disabled={disabled}
                    />
                )}
            </div>
            <div className="text-right">
                <span className="block text-[11px] text-muted-foreground md:hidden">Preço final</span>
                {priced ? <OfferUfPrice precosBase={product!.precosBase} ufs={ufs!} linhas={linhas} periodo={periodo} detail="none" className="items-end" /> : <span className="text-sm text-muted-foreground">—</span>}
            </div>
            <div className="flex items-center justify-self-end">
                <IconButton icon="map-pin" label={disabled ? "Ver preços por UF e parcelas" : "Preços por UF e parcelas"} onClick={() => setEditing(true)} disabled={!product} />
                {!disabled && <IconButton icon="trash-2" label={`Tirar ${product?.nome ?? "produto"} da oferta`} onClick={onRemove} />}
            </div>
            {priced && <OfferUfPriceTable product={product!} ufs={ufs!} linhas={linhas} periodo={periodo} conditions={conditions} className="md:col-span-4" />}
        </motion.li>
    )
}
