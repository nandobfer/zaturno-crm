"use client"

import { useId } from "react"
import { MoneyInput } from "@/components/crm/money-input"
import { FieldMessage } from "@/components/crm/field"
import { ToggleChip } from "../ToggleChip"

type Range = { de: number | null; ate: number | null }

const SHORTCUTS = [10_000, 50_000, 100_000] as const

interface RevenueFilterProps {
    value: Range | null | undefined
    onChange: (value: Range | null) => void
    /** Motivo do faturamento indisponível; `null` = disponível. */
    indisponivel?: string | null
    disabled?: boolean
}

/** Filtro "Faturamento dos últimos 12 meses" (#197): De/Até em R$ e os atalhos Qualquer / Acima de. */
export function RevenueFilter({ value, onChange, indisponivel = null, disabled }: RevenueFilterProps) {
    const id = useId()
    // Valor já gravado continua editável/removível mesmo indisponível.
    const off = disabled || (Boolean(indisponivel) && !value)
    const set = (patch: Partial<Range>) => {
        const next = { de: value?.de ?? null, ate: value?.ate ?? null, ...patch }
        onChange(next.de === null && next.ate === null ? null : next)
    }
    const invalid = value && value.de !== null && value.ate !== null && value.de > value.ate ? "De não pode ser maior que Até" : undefined

    return (
        <div className="space-y-2" role="group" aria-labelledby={`${id}-label`}>
            <span className="text-sm font-medium leading-none" id={`${id}-label`}>
                Faturamento dos últimos 12 meses
            </span>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                    <label className="text-xs font-medium" htmlFor={`${id}-de`}>
                        De R$
                    </label>
                    <MoneyInput id={`${id}-de`} allowEmpty value={value?.de ?? null} onChange={(de) => set({ de })} disabled={off} placeholder="0,00" className="w-full" />
                </div>
                <div className="space-y-1.5">
                    <label className="text-xs font-medium" htmlFor={`${id}-ate`}>
                        Até R$
                    </label>
                    <MoneyInput id={`${id}-ate`} allowEmpty value={value?.ate ?? null} onChange={(ate) => set({ ate })} disabled={off} placeholder="Sem limite" className="w-full" aria-invalid={Boolean(invalid)} />
                    <FieldMessage message={invalid} />
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                <ToggleChip active={!value} disabled={off} onToggle={() => onChange(null)}>
                    Qualquer
                </ToggleChip>
                {SHORTCUTS.map((amount) => {
                    const active = value?.de === amount && value.ate === null
                    return (
                        <ToggleChip key={amount} active={active} disabled={off} onToggle={() => onChange(active ? null : { de: amount, ate: null })}>
                            Acima de R$ {(amount / 1000).toLocaleString("pt-BR")} mil
                        </ToggleChip>
                    )
                })}
            </div>
            {indisponivel && <p className="text-xs text-muted-foreground">{indisponivel}</p>}
        </div>
    )
}
