"use client"

import { Controller, type FieldArrayWithId, type UseFormReturn } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { ShoppingCart, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MoneyInput } from "@/components/crm/money-input"
import { StatusBadge } from "@/components/crm/status-badge"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ProductThumb } from "@/features/products/components/ProductThumb"
import type { QuoteCreateInput } from "../../schemas"
import type { QuoteLineInfo } from "../../hooks/useQuoteEditor"
import type { QuoteStockView } from "@/features/stock/hooks/useQuoteStock"
import { QuoteItemStockInfo } from "@/features/stock/components/QuoteItemStockInfo"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

interface Line {
    info: QuoteLineInfo | undefined
    quantidade: number
    subtotal: number
}

interface QuoteItemRowsProps {
    form: UseFormReturn<QuoteCreateInput>
    fields: FieldArrayWithId<QuoteCreateInput, "itens">[]
    lines: Line[]
    onRemove: (index: number) => void
    /** Estoque dos itens (issue #116); ausente = sem estoque na tela. */
    stock?: QuoteStockView
}

/**
 * Itens da cotação: quantidade, preço negociado (com o piso indicado e recusa abaixo dele — RN-005)
 * e subtotal. Linhas entram e saem com animação. Com estoque, o disponível na filial e os selos
 * Insuficiente/Sem estoque (só aviso: a cotação pode ser enviada).
 */
export function QuoteItemRows({ form, fields, lines, onRemove, stock }: QuoteItemRowsProps) {
    if (fields.length === 0) {
        return <EmptyState icon={ShoppingCart} className="py-6" title="Nenhum item na cotação." description="Busque no catálogo e adicione os produtos, com ou sem oferta." />
    }
    return (
        <ul className="space-y-2" aria-label="Itens da cotação">
            <AnimatePresence initial={false}>
                {fields.map((field, index) => {
                    const line = lines[index]
                    const name = line?.info?.descricao ?? "Item"
                    return (
                        <motion.li
                            key={field.id}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, x: -8 }}
                            transition={{ duration: 0.2 }}
                            className="grid gap-2 rounded-lg border p-3 text-sm sm:grid-cols-[minmax(0,1fr)_6rem_10rem_7rem_auto] sm:items-start"
                        >
                            <div className="flex min-w-0 items-center gap-2">
                                <ProductThumb url={line?.info?.imagemUrl ?? null} className="h-9 w-9" />
                                <div className="min-w-0">
                                    <p className="truncate font-medium">{name}</p>
                                    <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                                        {line?.info?.ofertaNome ? <StatusBadge tone="brand">{line.info.ofertaNome}</StatusBadge> : <span>Preço de tabela</span>}
                                    </p>
                                    {stock?.enabled && <QuoteItemStockInfo stock={stock.item(field.productId, line?.quantidade ?? 0)} />}
                                </div>
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor={`quantidade-${field.id}`} className="text-xs sm:sr-only">
                                    Quantidade
                                </Label>
                                <Input id={`quantidade-${field.id}`} type="number" min={0} step="any" aria-label={`Quantidade de ${name}`} {...form.register(`itens.${index}.quantidade`, { valueAsNumber: true })} />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs sm:sr-only">Preço unitário</Label>
                                <Controller
                                    control={form.control}
                                    name={`itens.${index}.precoUnitario`}
                                    render={({ field: price }) => (
                                        <MoneyInput
                                            value={price.value ?? line?.info?.piso ?? 0}
                                            onChange={price.onChange}
                                            onBlur={price.onBlur}
                                            aria-label={`Preço unitário de ${name}`}
                                            min={line?.info?.piso}
                                            minMessage={line?.info ? `O preço mínimo de ${name} é ${brl(line.info.piso)}.` : undefined}
                                        />
                                    )}
                                />
                            </div>
                            <p className="pt-2 text-right font-mono text-sm sm:pt-2.5" aria-label={`Subtotal de ${name}`}>
                                {brl(line?.subtotal ?? 0)}
                            </p>
                            <Button type="button" size="icon" variant="ghost" className="justify-self-end" aria-label={`Remover ${name}`} onClick={() => onRemove(index)}>
                                <Trash2 className="h-4 w-4 text-destructive" aria-hidden />
                            </Button>
                        </motion.li>
                    )
                })}
            </AnimatePresence>
        </ul>
    )
}
