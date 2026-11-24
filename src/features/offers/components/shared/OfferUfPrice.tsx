"use client"

import { CalendarClock, MapPin } from "lucide-react"
import { AnimatePresence, motion } from "framer-motion"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/utils"
import { ALL_UFS } from "@/features/products/pricing"
import type { OfferLine } from "../../lines"
import { firstChange, groupUfPrices, offerUfPrices, todayBrasilia, type BasePriceRow, type OfferPeriod, type UfPriceGroup } from "../../pricing"
import { formatUnitPrice } from "@/features/products/price-label"
import { brl, PriceTag } from "./PriceTag"

export interface OfferUfPriceInput {
    precosBase: readonly BasePriceRow[]
    /** UFs das filiais da oferta; vazio = Todas as UFs. */
    ufs: readonly string[]
    /** Linhas de preço do produto na oferta (cada UF usa a sua ou a de Todas as UFs, #267). */
    linhas: readonly OfferLine[]
    periodo: OfferPeriod
}

const dayMonth = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`
const money = (value: number | null) => (value === null ? "sem preço" : formatUnitPrice(value))

function compute({ precosBase, ufs, linhas, periodo }: OfferUfPriceInput) {
    const prices = offerUfPrices(precosBase, ufs, linhas, periodo, todayBrasilia())
    const groups = groupUfPrices(prices)
    return { prices, groups, change: firstChange(prices) }
}

/** Rótulo do grupo: "Todas as UFs" (empresa sem filiais), "Demais UFs" (sem preço próprio) ou as siglas. */
function groupLabel(group: UfPriceGroup, groups: UfPriceGroup[]) {
    if (group.ufs.length === 1 && group.ufs[0] === ALL_UFS) return "Todas as UFs"
    if (!group.algumaPropria && groups.length > 1) return "Demais UFs"
    return group.ufs.join(", ")
}

function groupHint(group: UfPriceGroup, groups: UfPriceGroup[]) {
    const cheio = group.cheioMin !== group.cheioMax ? `${money(group.cheioMin)} a ${money(group.cheioMax)}` : money(group.cheioMin)
    const lines = [groupLabel(group, groups) === "Demais UFs" ? `${group.ufs.join(", ")}: sem preço próprio, usam o de Todas as UFs` : null, `Preço cheio: ${cheio}`]
    for (const point of group.mudancas) lines.push(`A partir de ${dayMonth(point.desde)}: ${money(point.preco)}`)
    return lines.filter(Boolean).join("\n")
}

/** Um chip por preço: siglas (ou "Demais UFs"), preço final e, se muda na vigência, o novo a partir de quando. */
function PriceChip({ group, groups }: { group: UfPriceGroup; groups: UfPriceGroup[] }) {
    const next = group.mudancas[0]
    return (
        <li title={groupHint(group, groups)} className="inline-flex items-baseline gap-1.5 rounded-md border bg-muted/40 px-2 py-0.5 text-[11px]">
            <span className="font-medium text-muted-foreground">{groupLabel(group, groups)}</span>
            <span className="font-mono tabular-nums">{money(group.preco)}</span>
            {next && (
                <span className="inline-flex items-baseline gap-1 text-warning">
                    → <span className="font-mono tabular-nums">{money(next.preco)}</span> a partir de {dayMonth(next.desde)}
                    {group.mudancas.length > 1 && <span>(+{group.mudancas.length - 1})</span>}
                </span>
            )}
        </li>
    )
}

/** Selo "Preço muda em dd/MM" (mesmo visual do selo da lista de produtos). */
export function PriceChangeBadge({ day, className }: { day: string; className?: string }) {
    return (
        <span className={cn("inline-flex items-center gap-1 rounded bg-warning px-1.5 py-0.5 text-[10px] font-medium text-warning", className)}>
            <CalendarClock className="h-2.5 w-2.5" aria-hidden />
            Preço muda em {dayMonth(day)}
        </span>
    )
}

/** Primeira mudança de preço dos itens dentro da vigência da oferta (selo no card). */
export function offerFirstChange(items: OfferUfPriceInput[]): string | null {
    return items.map((item) => compute(item).change).filter((day): day is string => day !== null).sort()[0] ?? null
}

interface OfferUfPriceProps extends OfferUfPriceInput {
    unidade?: string
    /** `tooltip`: detalhe por UF na dica (card, aba do produto); `none`: o detalhe fica nos chips abaixo (tela da oferta). */
    detail?: "tooltip" | "none"
    /** Selo "Preço muda em dd/MM" ao lado do preço. */
    showChange?: boolean
    className?: string
}

/**
 * Preço do produto na oferta pelas UFs das filiais dela: preço único quando não varia;
 * senão a faixa (menor → maior) no dia de referência, com o selo quando o preço muda na vigência.
 */
export function OfferUfPrice({ unidade, detail = "tooltip", showChange = true, className, ...input }: OfferUfPriceProps) {
    const { prices, groups, change } = compute(input)
    const priced = prices.filter((price): price is typeof price & { preco: number; precoCheio: number } => price.preco !== null && price.precoCheio !== null)
    if (priced.length === 0) return <span className={cn("text-xs text-muted-foreground", className)}>Sem preço nas UFs da oferta</span>
    const min = Math.min(...priced.map((price) => price.preco))
    const max = Math.max(...priced.map((price) => price.preco))
    const single = groups.length === 1
    const badge = (
        <AnimatePresence initial={false}>
            {showChange && change && (
                <motion.span key={change} initial={{ opacity: 0, y: -2 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                    <PriceChangeBadge day={change} />
                </motion.span>
            )}
        </AnimatePresence>
    )
    // Preço único: o cheio riscado só quando é o mesmo em todas as UFs (senão fica na dica).
    const value = single ? (
        <PriceTag preco={priced[0]!.preco} precoCheio={groups[0]!.cheioMin === groups[0]!.cheioMax ? priced[0]!.precoCheio : undefined} unidade={unidade} />
    ) : (
        <span className={cn("inline-flex items-baseline gap-1 font-mono text-sm font-semibold tabular-nums", priced.some((price) => price.preco < price.precoCheio) && "text-success")}>
            <AnimatedNumber value={min} formatter={formatUnitPrice} duration={0.3} />
            {/* Preço promocional igual em todas as UFs: o final não varia, só o cheio. */}
            {max !== min && (
                <>
                    {" – "}
                    <AnimatedNumber value={max} formatter={brl} duration={0.3} />
                </>
            )}
            {unidade && <span className="text-[0.85em] font-normal text-muted-foreground">/{unidade}</span>}
        </span>
    )

    const sameCheio = groups[0]!.cheioMin === groups[0]!.cheioMax
    if (detail === "none" || (single && !change && sameCheio))
        return (
            <span className={cn("inline-flex flex-col items-end gap-0.5", className)}>
                {value}
                {badge}
            </span>
        )
    return (
        <Tooltip
            side="left"
            delay={150}
            content={
                <>
                    <p className="mb-1.5 text-[11px] font-medium">Preço por UF</p>
                    <ul className="flex flex-col items-start gap-1">
                        {groups.map((group) => (
                            <PriceChip key={group.ufs.join()} group={group} groups={groups} />
                        ))}
                    </ul>
                </>
            }
        >
            <button type="button" className={cn("inline-flex flex-col items-end gap-0.5 rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused", className)} aria-label={single ? `Preço ${brl(min)}: detalhe por UF` : `Preço por UF: de ${brl(min)} a ${brl(max)}`}>
                <span className="inline-flex items-center gap-1">
                    {!single && <MapPin className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />}
                    {value}
                </span>
                {badge}
            </button>
        </Tooltip>
    )
}

/** Faixa fina abaixo do item (tela da oferta): um chip por preço; some quando o preço é único e não muda. */
export function OfferUfPriceChips({ className, ...input }: OfferUfPriceInput & { className?: string }) {
    const { groups, change } = compute(input)
    if (groups.length <= 1 && !change) return null
    return (
        <motion.ul initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} transition={{ duration: 0.2 }} className={cn("flex flex-wrap gap-1.5", className)} aria-label="Preço por UF">
            {groups.map((group) => (
                <PriceChip key={group.ufs.join()} group={group} groups={groups} />
            ))}
        </motion.ul>
    )
}
