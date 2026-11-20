"use client"

import { useId } from "react"
import { BoxInput } from "@/components/crm/box-input"
import { MoneyInput } from "@/components/crm/money-input"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Label } from "@/components/zaturno/field"
import type { Discount, DiscountType } from "../../constants"
import { discountUfPrices, todayBrasilia, type BasePriceRow, type OfferPeriod } from "../../pricing"
import { ALL_UFS } from "@/features/products/pricing"
import { OfferUfPrice } from "./OfferUfPrice"

type CashMode = "tabela" | DiscountType

const OPTIONS = [
    { value: "tabela", label: "Tabela", title: "Preço da tabela, sem desconto" },
    { value: "percentual", label: "%", title: "Desconto em %" },
    { value: "valor", label: "R$", title: "Desconto em R$" },
    { value: "preco_fixo", label: "Fixo", title: "Preço promocional" },
] as const satisfies ReadonlyArray<{ value: CashMode; label: string; title: string }>

const VALUE_LABEL: Record<DiscountType, string> = { percentual: "Desconto (%)", valor: "Desconto (R$)", preco_fixo: "Preço promocional (R$)" }

interface OfferCashFieldProps {
    value: Discount | null
    onChange: (value: Discount | null) => void
    /** Linha do tempo do à vista do produto e as UFs em que a linha vale. */
    precosBase: readonly BasePriceRow[]
    ufs: readonly string[]
    periodo: OfferPeriod
    disabled?: boolean
}

const range = (values: number[]) => (values.length === 0 ? null : { min: Math.min(...values), max: Math.max(...values) })

/**
 * À vista do produto na linha da oferta (#267), num seletor só: "Tabela" (preço da tabela, sem
 * desconto) ou o desconto em %, em R$ ou o preço promocional, com o valor ao lado e, à direita, o preço
 * que fica nas UFs em que a linha vale. Os erros ficam na conferência da linha.
 */
export function OfferCashField({ value, onChange, precosBase, ufs, periodo, disabled }: OfferCashFieldProps) {
    const id = useId()
    const today = todayBrasilia()
    const prices = ufs.length ? discountUfPrices(precosBase, ufs, value, periodo, today) : []
    const cheio = range(prices.flatMap((price) => (price.precoCheio === null ? [] : [price.precoCheio])))
    const final = range(prices.flatMap((price) => (price.preco === null ? [] : [price.preco])))
    const valid = value !== null && !Number.isNaN(value.valor)
    const select = (mode: CashMode) => {
        if (mode === "tabela") return onChange(null)
        // Preço promocional começa no preço que já valeria (o menor das UFs); os demais mantêm o número.
        if (mode === "preco_fixo") return onChange({ tipo: mode, valor: final?.min ?? cheio?.min ?? 0 })
        onChange({ tipo: mode, valor: value && value.tipo !== "preco_fixo" ? value.valor : mode === "percentual" ? 10 : 0 })
    }
    return (
        <div className="space-y-1">
            <Label htmlFor={value ? `${id}-valor` : undefined}>À vista</Label>
            <div className="flex flex-wrap items-center gap-2">
                <OptionTabs options={OPTIONS} value={value?.tipo ?? "tabela"} onChange={select} aria-label="Preço do à vista" size="xs" disabled={disabled} className="shrink-0 [&>button]:whitespace-nowrap [&>button]:px-3" />
                {value &&
                    (value.tipo === "percentual" ? (
                        <BoxInput
                            id={`${id}-valor`}
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            value={valid ? value.valor : ""}
                            onChange={(event) => onChange({ ...value, valor: event.target.value === "" ? Number.NaN : Number(event.target.value) })}
                            disabled={disabled}
                            aria-label={VALUE_LABEL[value.tipo]}
                            className="h-8 w-28"
                        />
                    ) : (
                        <MoneyInput id={`${id}-valor`} value={valid ? value.valor : 0} onChange={(valor) => onChange({ ...value, valor })} disabled={disabled} aria-label={VALUE_LABEL[value.tipo]} className="h-8 w-36" />
                    ))}
                {/* O preço como na linha do produto: verde quando há desconto, faixa quando as UFs variam. */}
                {!cheio ? (
                    <span className="text-xs text-muted-foreground">Sem preço na tabela</span>
                ) : (
                    (!value || valid) && <OfferUfPrice precosBase={precosBase} ufs={ufs} linhas={[{ uf: ALL_UFS, desconto: value, condicoes: {} }]} periodo={periodo} detail="none" showChange={false} className="ml-auto items-end" />
                )}
            </div>
        </div>
    )
}
