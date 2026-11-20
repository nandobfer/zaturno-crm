"use client"

import { useId } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Percent } from "lucide-react"
import { Button, IconButton } from "@/components/zaturno/button"
import { Label } from "@/components/zaturno/field"
import { Select } from "@/components/zaturno/select"
import { MoneyInput } from "@/components/crm/money-input"
import { ALL_UFS } from "@/features/products/pricing"
import type { OfferCondition } from "../../hooks/useOfferConditions"
import { ufLabel, type OfferLine } from "../../lines"
import { cashDiscountRate, discountUfPrices, lineUfs, todayBrasilia, type LineCheckProduct, type OfferPeriod } from "../../pricing"
import { OfferCashField } from "./OfferCashField"
import { brl } from "./PriceTag"

interface OfferLineCardProps {
    line: OfferLine
    linhas: readonly OfferLine[]
    /** UFs das filiais da oferta (vazio = empresa sem filiais: só Todas as UFs). */
    ufs: readonly string[]
    /** UFs que esta linha pode escolher (as da oferta ainda sem linha, mais a dela). */
    ufOptions: readonly string[]
    product: LineCheckProduct
    periodo: OfferPeriod
    conditions: readonly OfferCondition[]
    error: string | null
    disabled?: boolean
    canRemove: boolean
    onChange: (line: OfferLine) => void
    onRemove: () => void
}

/**
 * Tabela da condição nas UFs em que a linha vale, no dia de referência e nas mudanças da vigência: o
 * menor (o único valor que passa na conferência em todas elas) e o maior; `null` = sem preço na tabela.
 */
function tableRange(rows: LineCheckProduct["precosCondicoes"], chave: string, ufs: readonly string[], periodo: OfferPeriod): { min: number; max: number } | null {
    const prices = discountUfPrices(rows?.[chave] ?? [], ufs, null, periodo, todayBrasilia()).flatMap((price) => [price.precoCheio, ...price.mudancas.map((point) => point.precoCheio)].filter((value): value is number => value !== null))
    return prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null
}

const cents = (value: number) => Math.round(value * 100) / 100
const percent = (rate: number) => (rate * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })

const plain = (value: number) => value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * Uma linha de preço do produto na oferta (#267): a UF (ou Todas as UFs), o desconto do à vista ou o
 * preço da tabela e o valor final de cada condição (em branco = o da tabela), com a tabela das UFs em
 * que a linha vale como referência e o erro da conferência (mesmas regras do servidor).
 */
export function OfferLineCard({ line, linhas, ufs, ufOptions, product, periodo, conditions, error, disabled, canRemove, onChange, onRemove }: OfferLineCardProps) {
    const id = useId()
    const covered = lineUfs(linhas, line, ufs)
    const coveredLabel = line.uf === ALL_UFS && ufs.length > 0 ? (covered.length ? `Vale em ${covered.join(", ")}` : "Todas as UFs da oferta têm linha própria: esta linha não vale em nenhuma") : null
    const setCondition = (chave: string, valor: number | null) => {
        const condicoes = { ...line.condicoes }
        if (valor === null) delete condicoes[chave]
        else condicoes[chave] = valor
        onChange({ ...line, condicoes })
    }
    const ranges = Object.fromEntries(conditions.map((condition) => [condition.chave, tableRange(product.precosCondicoes, condition.chave, covered, periodo)]))
    // Atalho: o desconto do à vista sobre a tabela de cada parcela (o menor das UFs da linha), já
    // gravado como valor digitado: dá para ajustar depois e a conferência continua a mesma.
    const rate = cashDiscountRate(product.precosBase, covered, line.desconto, periodo, todayBrasilia())
    const applyRate = (value: number) =>
        onChange({ ...line, condicoes: { ...line.condicoes, ...Object.fromEntries(Object.entries(ranges).flatMap(([chave, range]) => (range ? [[chave, cents(range.min * (1 - value))]] : []))) } })
    return (
        <div className="space-y-3 rounded-md border bg-card p-3" data-testid={`linha-${line.uf}`}>
            <div className="flex flex-wrap items-end gap-3">
                <div className="w-48">
                    <Select
                        label="UF"
                        size="sm"
                        value={line.uf}
                        onValueChange={(uf) => onChange({ ...line, uf })}
                        options={ufOptions.map((uf) => ({ value: uf, label: ufLabel(uf) }))}
                        disabled={disabled}
                    />
                </div>
                {coveredLabel && <p className="flex-1 pb-2 text-xs text-muted-foreground">{coveredLabel}</p>}
                {canRemove && <IconButton icon="trash-2" label={`Tirar a linha ${ufLabel(line.uf)}`} className="ml-auto" onClick={onRemove} disabled={disabled} />}
            </div>
            <OfferCashField value={line.desconto} onChange={(desconto) => onChange({ ...line, desconto })} precosBase={product.precosBase} ufs={covered} periodo={periodo} disabled={disabled} />
            {conditions.length > 0 && rate !== null && !disabled && Object.values(ranges).some(Boolean) && (
                <Button size="sm" appearance="subtle" iconBefore={Percent} onClick={() => applyRate(rate)} className="-ml-150">
                    Aplicar {percent(rate)}% do à vista nas parcelas
                </Button>
            )}
            {conditions.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {conditions.map((condition) => {
                        const range = ranges[condition.chave] ?? null
                        const value = line.condicoes[condition.chave] ?? null
                        return (
                            <div key={condition.chave} className="space-y-1">
                                <Label htmlFor={`${id}-${condition.chave}`}>
                                    {condition.rotulo} <span className="font-normal text-muted-foreground">({condition.valorInformado === "parcela" ? "parcela" : "total"})</span>
                                </Label>
                                {/* Em branco = o valor da tabela (mostrado em cinza no campo); preenchido = o valor da oferta. */}
                                <MoneyInput
                                    id={`${id}-${condition.chave}`}
                                    allowEmpty
                                    value={value}
                                    onChange={(valor) => setCondition(condition.chave, valor)}
                                    disabled={disabled}
                                    placeholder={range ? plain(range.min) : undefined}
                                    className="h-8"
                                    aria-label={`${condition.rotulo} em ${ufLabel(line.uf)}`}
                                />
                                <p className="text-[11px] text-muted-foreground">
                                    {!range ? "Sem preço na tabela" : range.min === range.max ? `Tabela: ${brl(range.min)}` : `Tabela: ${brl(range.min)} a ${brl(range.max)}`}
                                    {range && value === null && !disabled && (
                                        <>
                                            {" · "}
                                            <button
                                                type="button"
                                                onClick={() => setCondition(condition.chave, range.min)}
                                                className="font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused"
                                                aria-label={`Usar o valor da tabela em ${condition.rotulo}${range.min === range.max ? "" : " (o menor)"}`}
                                            >
                                                {range.min === range.max ? "usar" : "usar o menor"}
                                            </button>
                                        </>
                                    )}
                                </p>
                            </div>
                        )
                    })}
                </div>
            )}
            <AnimatePresence initial={false}>
                {error && (
                    <motion.p key="erro" role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="text-body-small text-danger">
                        {error}
                    </motion.p>
                )}
            </AnimatePresence>
        </div>
    )
}
