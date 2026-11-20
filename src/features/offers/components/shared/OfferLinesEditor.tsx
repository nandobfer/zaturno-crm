"use client"

import { useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Plus } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { listItem } from "@/components/motion/presets"
import { ALL_UFS } from "@/features/products/pricing"
import type { OfferCondition } from "../../hooks/useOfferConditions"
import { sortLines, type OfferLine } from "../../lines"
import { offerLineErrors, todayBrasilia, type LineCheckProduct, type OfferPeriod } from "../../pricing"
import { OfferLineCard } from "./OfferLineCard"

interface OfferLinesEditorProps {
    value: readonly OfferLine[]
    onChange: (linhas: OfferLine[]) => void
    product: LineCheckProduct
    /** UFs das filiais da oferta (vazio = empresa sem filiais); `null` enquanto carrega. */
    ufs: readonly string[] | null
    periodo: OfferPeriod
    conditions: readonly OfferCondition[]
    rotulos: Readonly<Record<string, string>>
    disabled?: boolean
}

/** Erros das linhas (as mesmas regras do servidor), `[]` enquanto as UFs carregam. */
export function linesErrors(value: readonly OfferLine[], product: LineCheckProduct, ufs: readonly string[] | null, periodo: OfferPeriod, rotulos: Readonly<Record<string, string>>): Array<string | null> {
    if (!ufs) return []
    return offerLineErrors(product.precosBase, ufs, value, periodo, todayBrasilia(), { tabelas: product.precosCondicoes ?? {}, rotulos })
}

/**
 * Linhas de preço de um produto na oferta (#267): "Todas as UFs" e, quando o preço muda por UF, uma
 * linha para cada UF ("+ Adicionar UF", só as UFs das filiais da oferta). Na venda pela UF vale a
 * linha dela ou a de Todas as UFs; sem nenhuma, o produto não está na oferta naquela UF.
 */
export function OfferLinesEditor({ value, onChange, product, ufs, periodo, conditions, rotulos, disabled }: OfferLinesEditorProps) {
    const offerUfs = ufs ?? []
    const used = new Set(value.map((line) => line.uf))
    const free = [ALL_UFS, ...offerUfs].filter((uf) => !used.has(uf))
    const errors = linesErrors(value, product, ufs, periodo, rotulos)
    // Chave estável da linha: trocar a UF no seletor não pode desmontar o card (sairia um e entraria
    // outro embaixo, com o card "pulando"). A chave acompanha a linha na troca; linha nova ganha uma própria.
    const [keyOf, setKeyOf] = useState<Record<string, string>>({})
    const counter = useRef(0)
    const seen = new Set<string>()
    const keys = value.map((line, index) => {
        const key = keyOf[line.uf] ?? line.uf
        const unique = seen.has(key) ? `${key}#${index}` : key
        seen.add(unique)
        return unique
    })
    const update = (index: number, line: OfferLine) => {
        const before = value[index]
        if (before && before.uf !== line.uf) setKeyOf((current) => ({ ...current, [before.uf]: `livre-${counter.current++}`, [line.uf]: keys[index]! }))
        onChange(value.map((current, position) => (position === index ? line : current)))
    }
    const add = () => {
        const uf = free[0]
        if (!uf) return
        setKeyOf((current) => ({ ...current, [uf]: `nova-${counter.current++}` }))
        onChange(sortLines([...value, { uf, desconto: null, condicoes: {} }]))
    }
    return (
        <div className="space-y-3">
            <ul className="space-y-2">
                <AnimatePresence initial={false}>
                    {value.map((line, index) => (
                        <motion.li key={keys[index]} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit">
                            <OfferLineCard
                                line={line}
                                linhas={value}
                                ufs={offerUfs}
                                ufOptions={[line.uf, ...free]}
                                product={product}
                                periodo={periodo}
                                conditions={conditions}
                                error={errors[index] ?? null}
                                disabled={disabled}
                                canRemove={value.length > 1}
                                onChange={(next) => update(index, next)}
                                onRemove={() => onChange(value.filter((_, position) => position !== index))}
                            />
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
            {free.length > 0 && !disabled && (
                <Button onClick={add} iconBefore={Plus} size="sm">
                    {free[0] === ALL_UFS ? "Adicionar Todas as UFs" : "Adicionar UF"}
                </Button>
            )}
        </div>
    )
}
