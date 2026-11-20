"use client"

import { useState } from "react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { FREQUENCY_BANDS, FREQUENCY_BAND_LABEL, type FrequencyBand } from "../../../constants"
import { ToggleChip, toggleIn } from "../ToggleChip"

type Value = { periodoMeses: 12 | 24; faixas: FrequencyBand[] }

const PERIOD_OPTIONS = [
    { value: "12", label: "Últimos 12 meses" },
    { value: "24", label: "Últimos 24 meses" },
] as const

interface FrequencyFilterProps {
    value: Value | null | undefined
    onChange: (value: Value | null) => void
    disabled?: boolean
}

/** "Frequência média de compra": período de análise (12 ou 24 meses) e as faixas de dias entre compras. */
export function FrequencyFilter({ value, onChange, disabled }: FrequencyFilterProps) {
    // Sem faixa marcada o filtro não existe; o período escolhido fica guardado aqui até marcar uma.
    const [period, setPeriod] = useState<12 | 24>(value?.periodoMeses ?? 12)
    const periodoMeses = value?.periodoMeses ?? period
    return (
        <div className="space-y-2">
            <span className="text-sm font-medium leading-none" id="segment-frequency">
                Frequência média de compra
            </span>
            <OptionTabs
                aria-labelledby="segment-frequency"
                options={PERIOD_OPTIONS}
                value={String(periodoMeses) as "12" | "24"}
                onChange={(next) => {
                    const meses = next === "24" ? 24 : 12
                    setPeriod(meses)
                    if (value) onChange({ ...value, periodoMeses: meses })
                }}
                disabled={disabled}
                className="w-full"
            />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Faixas de frequência">
                {FREQUENCY_BANDS.map((band) => (
                    <ToggleChip
                        key={band}
                        active={(value?.faixas ?? []).includes(band)}
                        disabled={disabled}
                        onToggle={() => {
                            const faixas = toggleIn(value?.faixas, band)
                            onChange(faixas.length ? { periodoMeses, faixas } : null)
                        }}
                    >
                        {FREQUENCY_BAND_LABEL[band]}
                    </ToggleChip>
                ))}
            </div>
            <p className="text-xs text-muted-foreground">Dias entre as compras, na média do período. Quem comprou poucas vezes fica em “Sem histórico suficiente”.</p>
        </div>
    )
}
