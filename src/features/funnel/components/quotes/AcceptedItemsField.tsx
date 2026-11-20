"use client"

import { motion } from "framer-motion"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { listContainer, listItem } from "@/components/motion/presets"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import type { QuoteItemDto } from "../../types"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

interface AcceptedItemsFieldProps {
    itens: ReadonlyArray<QuoteItemDto>
    /** Itens desmarcados (alternativas que o cliente não levou). */
    recusados: ReadonlySet<string>
    onToggle: (itemId: string, aceito: boolean) => void
}

/**
 * Itens que o cliente levou na conversão de uma cotação com alternativas (RN-009): todos vêm
 * marcados; o valor convertido é a soma só dos marcados.
 */
export function AcceptedItemsField({ itens, recusados, onToggle }: AcceptedItemsFieldProps) {
    const valor = itens.reduce((sum, item) => (recusados.has(item.id) ? sum : sum + item.subtotal), 0)
    const nenhum = recusados.size >= itens.length
    return (
        <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Itens que o cliente levou</legend>
            <motion.ul variants={listContainer} initial="hidden" animate="visible" className="space-y-1.5">
                {itens.map((item) => {
                    const aceito = !recusados.has(item.id)
                    return (
                        <motion.li key={item.id} variants={listItem} className="flex items-center gap-3 rounded-md border px-3 py-2">
                            <Checkbox id={`item-aceito-${item.id}`} checked={aceito} onCheckedChange={(checked) => onToggle(item.id, checked)} />
                            <Label htmlFor={`item-aceito-${item.id}`} className={cn("min-w-0 flex-1 cursor-pointer text-xs font-normal", !aceito && "text-muted-foreground line-through")}>
                                {item.quantidade.toLocaleString("pt-BR")} {item.unidade} · {item.descricao}
                            </Label>
                            <span className={cn("font-mono text-xs", !aceito && "text-muted-foreground line-through")}>{brl(item.subtotal)}</span>
                        </motion.li>
                    )
                })}
            </motion.ul>
            {nenhum ? (
                <p role="alert" className="text-xs text-destructive">
                    Marque ao menos um item que o cliente aceitou.
                </p>
            ) : (
                <p className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Valor convertido</span>
                    <AnimatedNumber value={valor} formatter={brl} className="font-mono font-semibold" />
                </p>
            )}
        </fieldset>
    )
}
