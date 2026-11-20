"use client"

import { useDeferredValue, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { X } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { SearchPicker } from "@/components/crm/search-picker"
import { useProductOptions } from "@/features/products/hooks/useProducts"
import { ProductOptionRow } from "@/features/offers/components/form/ProductPicker"
import { PURCHASE_RULE_PRODUCTS_MAX } from "@/features/purchase-history/utils/purchase-rules"

interface RuleProductsFieldProps {
    value: string[]
    onChange: (productIds: string[]) => void
    disabled?: boolean
    /** Rótulo acessível (ex.: "Produtos da regra 1"). */
    label: string
    /** Texto de ajuda sem produto escolhido (`null` = nenhum). Padrão: o das regras de compra. */
    hint?: string | null
}

/**
 * Produtos escolhidos de uma regra de compra (qualquer um deles vale): chips com remoção e a busca do
 * catálogo por nome ou SKU. Inativos também valem (o histórico é do que o cliente já comprou).
 */
export function RuleProductsField({ value, onChange, disabled, label, hint }: RuleProductsFieldProps) {
    const reduce = useReducedMotion()
    const [open, setOpen] = useState(false)
    const [busca, setBusca] = useState("")
    const deferred = useDeferredValue(busca.trim())
    const options = useProductOptions(deferred, [], open)
    const chosen = useProductOptions("", value, value.length > 0)
    const selected = new Set(value)
    const names = new Map((chosen.data ?? []).map((product) => [product.id, product.nome]))
    const full = value.length >= PURCHASE_RULE_PRODUCTS_MAX

    return (
        <div className="space-y-2">
            {value.length > 0 && (
                <ul className="flex flex-wrap gap-1.5" aria-label={label}>
                    <AnimatePresence initial={false}>
                        {value.map((id) => (
                            <motion.li key={id} initial={reduce ? false : { opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={reduce ? undefined : { opacity: 0, scale: 0.85 }} transition={{ duration: 0.15 }} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 py-0.5 pl-2.5 pr-1 text-xs font-medium text-primary">
                                <span className="truncate">{names.get(id) ?? "Produto"}</span>
                                {!disabled && (
                                    <button type="button" onClick={() => onChange(value.filter((item) => item !== id))} className="rounded-full p-0.5 hover:bg-primary/20" aria-label={`Remover ${names.get(id) ?? "produto"}`}>
                                        <X className="h-3 w-3" aria-hidden />
                                    </button>
                                )}
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            <SearchPicker
                trigger={
                    <Button size="sm" fullWidth iconBefore="plus" disabled={disabled || full}>
                        {full ? `Máximo de ${PURCHASE_RULE_PRODUCTS_MAX} produtos` : "Adicionar produto"}
                    </Button>
                }
                items={(options.data ?? []).filter((product) => !selected.has(product.id))}
                getKey={(product) => product.id}
                onPick={(product) => onChange([...value, product.id])}
                onSearchChange={setBusca}
                onOpenChange={setOpen}
                renderItem={(product) => <ProductOptionRow imagemUrl={product.imagemUrl} nome={product.nome} sku={product.sku} detail={product.ativo ? undefined : "inativo"} aside={null} />}
                loading={options.isLoading}
                fetching={options.isFetching}
                disabled={disabled || full}
                align="start"
                placeholder="Buscar por nome ou SKU..."
                searchLabel="Buscar produto"
                listLabel="Produtos"
                emptyText="Nenhum produto disponível"
                emptySearchText="Nenhum produto encontrado"
                loadingText="Carregando produtos…"
            />
            {value.length === 0 && hint !== null && <p className="text-xs text-muted-foreground">{hint ?? "Escolha ao menos um produto: vale a compra de qualquer um deles."}</p>}
        </div>
    )
}
