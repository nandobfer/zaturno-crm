"use client"

import { AnimatePresence, motion } from "framer-motion"
import { RangeSlider } from "@/components/crm/range-slider"
import { Slider } from "@/components/crm/slider"
import { Switch } from "@/components/zaturno/switch"
import { cn } from "@/lib/utils"
import { PURCHASE_WINDOW_MAX_MONTHS, hasRiskBand, monthsLabel, type PurchaseWindow } from "../../constants"

const MARKS = [1, 6, 12, 18, 24, 36, 48].map((value) => ({ value }))
/** Ao religar a faixa "Em risco", o inativo nasce 6 meses depois do ativo. */
const RISK_BAND_MONTHS = 6

interface PurchaseWindowSliderProps {
    value: PurchaseWindow
    onChange: (value: PurchaseWindow) => void
    disabled?: boolean
}

/** Interruptor da faixa "Em risco": desligado grava os prazos iguais; religado, o inativo nasce 6 meses depois do ativo. */
export function RiskBandSwitch({ value, onChange, disabled }: PurchaseWindowSliderProps) {
    const toggle = (on: boolean) => {
        if (!on) return onChange({ ativoMeses: value.ativoMeses, inativoMeses: value.ativoMeses })
        const inativoMeses = Math.min(value.ativoMeses + RISK_BAND_MONTHS, PURCHASE_WINDOW_MAX_MONTHS)
        onChange({ ativoMeses: Math.min(value.ativoMeses, inativoMeses - 1), inativoMeses })
    }
    return (
        <div className="flex shrink-0 items-center gap-2">
            <span aria-hidden className="text-xs text-muted-foreground">Faixa &quot;Em risco&quot;</span>
            <Switch label='Usar a faixa "Em risco"' isLabelHidden checked={hasRiskBand(value)} onCheckedChange={toggle} disabled={disabled} />
        </div>
    )
}

/**
 * Régua da situação de compra: legenda com os prazos e dois pontos (ativo até / inativo depois de) num
 * trilho pintado nas três faixas. Encostando, um ponto empurra o outro (ativo sempre 1 mês antes do inativo).
 * Sem a faixa "Em risco" (prazos iguais), um ponto só: ativo até X, inativo depois disso. O interruptor
 * (`RiskBandSwitch`) fica no cabeçalho de quem usa a régua.
 */
export function PurchaseWindowSlider({ value, onChange, disabled }: PurchaseWindowSliderProps) {
    const { ativoMeses: ativo, inativoMeses: inativo } = value
    const risk = hasRiskBand(value)
    const legend = [
        { tone: "bg-success-bold", label: "Ativo", detail: `até ${monthsLabel(ativo)}` },
        ...(risk ? [{ tone: "bg-warning-bold", label: "Em risco", detail: `de ${ativo} a ${monthsLabel(inativo)}` }] : []),
        { tone: "bg-danger-bold", label: "Inativo", detail: `mais de ${monthsLabel(inativo)}` },
    ]

    return (
        <div className="space-y-3">
            <ul className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs">
                <AnimatePresence initial={false}>
                    {legend.map((item) => (
                        <motion.li
                            key={item.label}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.15 }}
                            className="flex items-center gap-1.5 whitespace-nowrap"
                        >
                            <span aria-hidden className={cn("h-2 w-2 rounded-full", item.tone)} />
                            <span className="font-medium">{item.label}</span>
                            <span className="tabular-nums text-muted-foreground">{item.detail}</span>
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
            {risk ? (
                <RangeSlider
                    value={[ativo, inativo]}
                    onChange={([ativoMeses, inativoMeses]) => onChange({ ativoMeses, inativoMeses })}
                    min={1}
                    max={PURCHASE_WINDOW_MAX_MONTHS}
                    collision="push"
                    thumbs={[
                        { "aria-label": "Ativo até (meses)", className: "border-(--sp-background-success-bold) ring-(--sp-background-success-bold)/30" },
                        { "aria-label": "Inativo depois de (meses)", className: "border-(--sp-background-danger-bold) ring-(--sp-background-danger-bold)/30" },
                    ]}
                    segments={["bg-success-bold", "bg-warning-bold", "bg-danger-bold/80"]}
                    formatValue={monthsLabel}
                    marks={MARKS}
                    disabled={disabled}
                />
            ) : (
                <Slider
                    value={ativo}
                    onChange={(months) => onChange({ ativoMeses: months, inativoMeses: months })}
                    min={1}
                    max={PURCHASE_WINDOW_MAX_MONTHS}
                    aria-label="Ativo até (meses)"
                    formatValue={monthsLabel}
                    marks={MARKS}
                    disabled={disabled}
                    classNames={{ track: "bg-danger-bold/80", range: "rounded-r-none bg-success-bold", thumb: "border-(--sp-background-success-bold) ring-(--sp-background-success-bold)/30" }}
                />
            )}
        </div>
    )
}
