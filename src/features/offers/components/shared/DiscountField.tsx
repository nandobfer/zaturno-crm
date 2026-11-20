"use client"

import { useId } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { BoxInput } from "@/components/crm/box-input"
import { MoneyInput } from "@/components/crm/money-input"
import { Label } from "@/components/zaturno/field"
import { OptionTabs } from "@/components/crm/option-tabs"
import { cn } from "@/lib/utils"
import { finalPrice, type Discount, type DiscountType } from "../../constants"
import { discountUfPrices, offerDiscountError, todayBrasilia } from "../../pricing"
import { linesFromDiscount } from "../../lines"
import { OfferUfPrice, type OfferUfPriceInput } from "./OfferUfPrice"
import { brl } from "./PriceTag"

const OPTIONS = [
    { value: "percentual", label: "%" },
    { value: "valor", label: "R$ de desconto" },
    { value: "preco_fixo", label: "Preço promocional" },
] as const satisfies ReadonlyArray<{ value: DiscountType; label: string }>

/** Linha da tabela de itens: rótulos curtos, texto completo na dica e no leitor de tela. */
const COMPACT_OPTIONS = [
    { value: "percentual", label: "%", title: "Desconto em %" },
    { value: "valor", label: "R$", title: "R$ de desconto" },
    { value: "preco_fixo", label: "Fixo", title: "Preço promocional" },
] as const satisfies ReadonlyArray<{ value: DiscountType; label: string; title: string }>

const VALUE_LABEL: Record<DiscountType, string> = {
    percentual: "Desconto (%)",
    valor: "Desconto (R$)",
    preco_fixo: "Preço promocional (R$)",
}

interface DiscountFieldProps {
    value: Discount
    onChange: (value: Discount) => void
    /**
     * Linha do tempo do preço base do produto, as UFs das filiais da oferta e a vigência: o preço final
     * aparece ao vivo e o desconto é conferido contra o MENOR preço dessas UFs em toda a vigência
     * (`offerDiscountError`, como no servidor). `null` enquanto carrega.
     */
    prices: Omit<OfferUfPriceInput, "linhas"> | null
    error?: string
    disabled?: boolean
    /** Linha da tabela de itens (sem rótulos visíveis nem o resumo do preço). */
    compact?: boolean
}

/**
 * Desconto de um produto na oferta: tipo (OptionTabs) + valor, com o preço final (por UF) e a
 * economia calculados ao vivo pelas mesmas funções do servidor (`finalPrice`, `offerDiscountError`).
 */
export function DiscountField({ value, onChange, prices, error, disabled, compact }: DiscountFieldProps) {
    const id = useId()
    const valid = !Number.isNaN(value.valor)
    // Menor preço das UFs da oferta: a base do preço promocional sugerido e da economia.
    const today = todayBrasilia()
    const precoCheio = prices ? (discountUfPrices(prices.precosBase, prices.ufs, value, prices.periodo, today)[0]?.precoCheio ?? null) : null
    const preco = precoCheio !== null && valid ? finalPrice(precoCheio, value) : null
    const problem = error ?? (prices && valid ? offerDiscountError(prices.precosBase, prices.ufs, value, prices.periodo, today) : null)
    const economia = precoCheio !== null && preco !== null ? precoCheio - preco : 0
    const tipoTabs = (
        <OptionTabs
            options={compact ? COMPACT_OPTIONS : OPTIONS}
            value={value.tipo}
            onChange={(tipo) =>
                onChange({
                    tipo,
                    valor: tipo === "preco_fixo" && precoCheio !== null && valid ? finalPrice(precoCheio, value) : value.valor,
                })
            }
            aria-label="Tipo de desconto"
            disabled={disabled}
            size={compact ? "xs" : "sm"}
            className={cn(compact && "min-w-0 flex-1")}
        />
    )

    return (
        <div className={cn("space-y-2", compact && "space-y-1")}>
            {!compact && tipoTabs}
            <div className={cn(compact ? "flex items-center gap-2" : "grid gap-3 sm:grid-cols-2")}>
                {compact && tipoTabs}
                <div className={cn(compact ? cn("shrink-0", value.tipo === "percentual" ? "w-28" : "w-36") : "space-y-1.5")}>
                    <Label htmlFor={`${id}-valor`} isHidden={compact}>
                        {VALUE_LABEL[value.tipo]}
                    </Label>
                    {value.tipo === "percentual" ? (
                        <BoxInput
                            id={`${id}-valor`}
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            value={valid ? value.valor : ""}
                            onChange={(event) => onChange({ ...value, valor: event.target.value === "" ? Number.NaN : Number(event.target.value) })}
                            disabled={disabled}
                            aria-invalid={Boolean(problem)}
                            aria-describedby={problem ? `${id}-erro` : undefined}
                            aria-label={compact ? VALUE_LABEL[value.tipo] : undefined}
                            className={cn(compact && "h-8")}
                        />
                    ) : (
                        <MoneyInput
                            id={`${id}-valor`}
                            value={valid ? value.valor : 0}
                            onChange={(valor) => onChange({ ...value, valor })}
                            disabled={disabled}
                            aria-invalid={Boolean(problem)}
                            aria-describedby={problem ? `${id}-erro` : undefined}
                            aria-label={compact ? VALUE_LABEL[value.tipo] : undefined}
                            className={cn(compact && "h-8")}
                        />
                    )}
                </div>
                {!compact && (
                    <div className="flex flex-col justify-end rounded-md border bg-muted/40 px-3 py-2">
                        <span className="text-xs text-muted-foreground">Preço final</span>
                        {prices && valid && precoCheio !== null ? (
                            <OfferUfPrice {...prices} linhas={linesFromDiscount(value)} className="items-start text-base" />
                        ) : (
                            <span className="text-sm text-muted-foreground">—</span>
                        )}
                    </div>
                )}
            </div>
            <AnimatePresence initial={false} mode="wait">
                {problem ? (
                    <motion.p
                        key="erro"
                        id={`${id}-erro`}
                        role="alert"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15 }}
                        className="text-body-small text-danger"
                    >
                        {problem}
                    </motion.p>
                ) : (
                    !compact &&
                    economia > 0 && (
                        <motion.p
                            key="economia"
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.15 }}
                            className="text-xs text-success"
                        >
                            Economia de {brl(economia)} por unidade ({Math.round((economia / (precoCheio || 1)) * 100)}%).
                        </motion.p>
                    )
                )}
            </AnimatePresence>
        </div>
    )
}

export const DEFAULT_DISCOUNT: Discount = { tipo: "percentual", valor: 10 }
