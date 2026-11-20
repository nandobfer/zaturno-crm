"use client"

import { useId, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarClock, ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import type { OfferCondition } from "../../hooks/useOfferConditions"
import { lineFor, ufLabel, type OfferLine } from "../../lines"
import { offerUfPrices, priceInUf, referenceDay, todayBrasilia, visibleChanges, type LineCheckProduct, type OfferPeriod } from "../../pricing"
import { brl } from "../shared/PriceTag"

interface OfferUfPriceTableProps {
    product: LineCheckProduct
    ufs: readonly string[]
    linhas: readonly OfferLine[]
    periodo: OfferPeriod
    conditions: readonly OfferCondition[]
    className?: string
}

interface TableRow {
    ufs: string[]
    cheio: number | null
    preco: number | null
    /** Primeira mudança visível do preço final na vigência. */
    muda: { desde: string; preco: number | null } | null
    condicoes: Array<{ valor: number | null; oferta: boolean }>
}

const dayMonth = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`
const money = (value: number | null) => (value === null ? "—" : brl(value))

/** Linhas da tabela: uma por UF, juntando as UFs com os mesmos valores (tabela, oferta, mudança e parcelas). */
function buildRows({ product, ufs, linhas, periodo, conditions }: OfferUfPriceTableProps): TableRow[] {
    const today = todayBrasilia()
    const ref = referenceDay(periodo, today)
    const groups = new Map<string, TableRow>()
    for (const price of offerUfPrices(product.precosBase, ufs, linhas, periodo, today)) {
        const line = lineFor(linhas, price.uf)
        const change = visibleChanges(price)[0]
        const row: TableRow = {
            ufs: [price.uf],
            cheio: price.precoCheio,
            preco: price.preco,
            muda: change ? { desde: change.desde, preco: change.preco } : null,
            condicoes: conditions.map((condition) => {
                const offered = line?.condicoes[condition.chave]
                return typeof offered === "number" ? { valor: offered, oferta: true } : { valor: priceInUf(product.precosCondicoes?.[condition.chave] ?? [], price.uf, ref), oferta: false }
            }),
        }
        const key = JSON.stringify([row.cheio, row.preco, row.muda, row.condicoes])
        const group = groups.get(key)
        if (group) group.ufs.push(price.uf)
        else groups.set(key, row)
    }
    return [...groups.values()]
}

/**
 * Preço do produto em cada UF da oferta (#267), numa tabela que abre e fecha abaixo do item: tabela,
 * preço na oferta, desconto e, com condições de pagamento, o valor de cada uma (o da oferta em
 * destaque; o da tabela em cinza). UFs com os mesmos valores ficam numa linha só. Só aparece quando
 * o preço varia por UF, muda na vigência ou há condições.
 */
export function OfferUfPriceTable(props: OfferUfPriceTableProps) {
    const id = useId()
    const [open, setOpen] = useState(false)
    const rows = buildRows(props)
    const priced = rows.filter((row) => row.preco !== null)
    if (rows.length === 0 || (rows.length === 1 && !rows[0]!.muda && props.conditions.length === 0)) return null
    const min = Math.min(...priced.map((row) => row.preco!))
    const max = Math.max(...priced.map((row) => row.preco!))
    const ufCount = rows.reduce((sum, row) => sum + row.ufs.length, 0)
    const resumo = priced.length === 0 ? "sem preço" : min === max ? brl(min) : `${brl(min)} a ${brl(max)}`
    return (
        <div className={cn("rounded-md border bg-muted/30", props.className)}>
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                aria-controls={`${id}-tabela`}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused"
            >
                <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.15 }} className="inline-flex">
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                </motion.span>
                <span className="font-medium text-foreground">Preço por UF</span>
                <span>
                    {ufCount} {ufCount === 1 ? "UF" : "UFs"} · {resumo}
                </span>
            </button>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.div id={`${id}-tabela`} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                        <div className="overflow-x-auto border-t">
                            <table className="w-full text-xs tabular-nums">
                                <thead>
                                    <tr className="text-left text-[11px] text-muted-foreground">
                                        <th className="px-3 py-1.5 font-medium">UF</th>
                                        <th className="px-3 py-1.5 text-right font-medium">Tabela</th>
                                        <th className="px-3 py-1.5 text-right font-medium">Na oferta</th>
                                        <th className="px-3 py-1.5 text-right font-medium">Desconto</th>
                                        {props.conditions.map((condition) => (
                                            <th key={condition.chave} className="px-3 py-1.5 text-right font-medium" title={condition.valorInformado === "parcela" ? "Valor da parcela" : "Valor total"}>
                                                {condition.rotulo}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((row) => {
                                        const desconto = row.cheio && row.preco !== null && row.preco < row.cheio ? Math.round((1 - row.preco / row.cheio) * 1000) / 10 : null
                                        return (
                                            <tr key={row.ufs.join()} className="border-t border-border/60">
                                                <td className="px-3 py-1.5 font-medium">
                                                    {row.ufs.map(ufLabel).join(", ")}
                                                    {row.muda && (
                                                        <span className="mt-0.5 flex items-center gap-1 text-[10px] font-normal text-warning">
                                                            <CalendarClock className="h-2.5 w-2.5" aria-hidden />
                                                            {money(row.muda.preco)} a partir de {dayMonth(row.muda.desde)}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-1.5 text-right font-mono text-muted-foreground">{money(row.cheio)}</td>
                                                <td className={cn("px-3 py-1.5 text-right font-mono font-semibold", desconto && "text-success")}>{money(row.preco)}</td>
                                                <td className="px-3 py-1.5 text-right text-muted-foreground">{desconto ? `${desconto.toLocaleString("pt-BR")}%` : "—"}</td>
                                                {row.condicoes.map((condicao, index) => (
                                                    <td key={props.conditions[index]!.chave} className={cn("px-3 py-1.5 text-right font-mono", condicao.oferta ? "font-semibold text-success" : "text-muted-foreground")} title={condicao.oferta ? "Valor da oferta" : "Valor da tabela"}>
                                                        {money(condicao.valor)}
                                                    </td>
                                                ))}
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
