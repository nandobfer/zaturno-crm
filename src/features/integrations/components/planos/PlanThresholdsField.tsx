"use client"

import { RangeSlider } from "@/components/crm/range-slider"
import type { PlanThresholds } from "@/features/plans/schemas"

const MARKS = [
    { value: 1, label: "1%" },
    { value: 50, label: "50%" },
    { value: 99, label: "99%" },
] as const

interface PlanThresholdsFieldProps {
    value: PlanThresholds
    onChange: (value: PlanThresholds) => void
    disabled?: boolean
}

/**
 * Limiares de alerta globais do consumo dos planos (ZC-12): verde até o primeiro ponto, amarelo entre os pontos e
 * vermelho depois do segundo (a faixa no topo do app aparece no vermelho). O bloqueio é sempre em 100%.
 */
export function PlanThresholdsField({ value, onChange, disabled }: PlanThresholdsFieldProps) {
    return (
        <section className="flex flex-col gap-150" aria-labelledby="plan-thresholds-title">
            <div className="flex flex-col gap-025">
                <h3 id="plan-thresholds-title" className="text-body font-semibold text-default">
                    Limiares de alerta
                </h3>
                <p className="text-body-small text-subtle">
                    Verde até {value.alerta}%, amarelo até {value.critico}% e vermelho depois. No vermelho, quem vê o plano recebe o aviso no topo do app; em 100% o uso é
                    bloqueado.
                </p>
            </div>
            <RangeSlider
                value={[value.alerta, value.critico]}
                onChange={([alerta, critico]) => onChange({ alerta, critico })}
                min={1}
                max={99}
                minGap={1}
                collision="push"
                thumbs={[
                    { "aria-label": "Amarelo a partir de (%)", className: "border-(--sp-background-warning-bold) ring-(--sp-background-warning-bold)/30" },
                    { "aria-label": "Vermelho a partir de (%)", className: "border-(--sp-background-danger-bold) ring-(--sp-background-danger-bold)/30" },
                ]}
                segments={["bg-success-bold", "bg-warning-bold", "bg-danger-bold/80"]}
                formatValue={(n) => `${n}%`}
                marks={MARKS}
                disabled={disabled}
            />
        </section>
    )
}
