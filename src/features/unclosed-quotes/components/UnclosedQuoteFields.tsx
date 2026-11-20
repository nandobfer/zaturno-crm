"use client"

import { useId } from "react"
import { MoneyInput } from "@/components/crm/money-input"
import { FieldMessage } from "@/components/crm/field"
import { RuleProductsField } from "@/features/campaigns/components/wizard/purchase/RuleProductsField"
import { ToggleChip, toggleIn } from "@/features/campaigns/components/wizard/ToggleChip"
import { UNCLOSED_REASONS, UNCLOSED_REASON_LABEL, UNCLOSED_SITUATIONS, UNCLOSED_SITUATION_LABEL } from "../constants"
import type { UnclosedQuoteFilter } from "../schemas"
import { UnclosedPeriodField } from "./UnclosedPeriodField"

interface UnclosedQuoteFieldsProps {
    value: UnclosedQuoteFilter
    onChange: (value: UnclosedQuoteFilter) => void
    disabled?: boolean
}

type Range = NonNullable<UnclosedQuoteFilter["valor"]>

/** Tira o que ficou vazio. O filtro ligado sem recortes é `{ periodo: null }` (um objeto vazio não seria gravado). */
export function compactUnclosedFilter(filter: UnclosedQuoteFilter): UnclosedQuoteFilter {
    const next: UnclosedQuoteFilter = { periodo: filter.periodo && (filter.periodo.atalho || filter.periodo.de || filter.periodo.ate) ? filter.periodo : null }
    if (filter.situacoes?.length) next.situacoes = filter.situacoes
    if (filter.motivos?.length) next.motivos = filter.motivos
    if (filter.productIds?.length) next.productIds = filter.productIds
    if (filter.valor && (filter.valor.de !== null || filter.valor.ate !== null)) next.valor = filter.valor
    return next
}

/**
 * Recortes da cotação não fechada (GO-DEV-968): período, situação, motivo, produto e valor. O mesmo
 * componente serve ao Segmento da campanha, aos públicos prontos e à Lista do funil.
 */
export function UnclosedQuoteFields({ value, onChange, disabled }: UnclosedQuoteFieldsProps) {
    const id = useId()
    const set = (patch: Partial<UnclosedQuoteFilter>) => onChange(compactUnclosedFilter({ ...value, ...patch }))
    const onlyExpired = value.situacoes?.length === 1 && value.situacoes[0] === "vencida"
    const withReason = Boolean(value.motivos?.length)
    const toggleSituation = (situation: (typeof UNCLOSED_SITUATIONS)[number]) => {
        const situacoes = toggleIn(value.situacoes, situation)
        // Motivo só existe para Perdida: ficar só com Vencida solta os motivos escolhidos (o filtro nunca fica contraditório).
        set(situacoes.length === 1 && situacoes[0] === "vencida" ? { situacoes, motivos: [] } : { situacoes })
    }
    const setRange = (patch: Partial<Range>) => set({ valor: { de: value.valor?.de ?? null, ate: value.valor?.ate ?? null, ...patch } })
    const invalidRange = value.valor && value.valor.de !== null && value.valor.ate !== null && value.valor.de > value.valor.ate ? "De não pode ser maior que Até" : undefined

    return (
        <div className="space-y-4">
            <UnclosedPeriodField value={value.periodo} onChange={(periodo) => set({ periodo })} disabled={disabled} />

            <div className="space-y-2" role="group" aria-labelledby={`${id}-situacao`}>
                <span className="text-sm font-medium leading-none" id={`${id}-situacao`}>
                    Situação
                </span>
                <div className="flex flex-wrap gap-2">
                    {UNCLOSED_SITUATIONS.map((situation) => (
                        <ToggleChip key={situation} active={(value.situacoes ?? []).includes(situation)} disabled={disabled} onToggle={() => toggleSituation(situation)}>
                            {UNCLOSED_SITUATION_LABEL[situation]}
                        </ToggleChip>
                    ))}
                </div>
                <p className="text-xs text-muted-foreground">Perdida: o lead foi marcado como Perdido depois do envio. Vencida: a validade passou com o lead em andamento. Sem escolha, valem as duas.</p>
            </div>

            <div className="space-y-2" role="group" aria-labelledby={`${id}-motivo`}>
                <span className="text-sm font-medium leading-none" id={`${id}-motivo`}>
                    Motivo da perda
                </span>
                <div className="flex flex-wrap gap-2">
                    {UNCLOSED_REASONS.map((reason) => (
                        <ToggleChip key={reason} active={(value.motivos ?? []).includes(reason)} disabled={disabled || onlyExpired} onToggle={() => set({ motivos: toggleIn(value.motivos, reason) })}>
                            {UNCLOSED_REASON_LABEL[reason]}
                        </ToggleChip>
                    ))}
                </div>
                <p className="text-xs text-muted-foreground" aria-live="polite">
                    {onlyExpired ? "Só as cotações Perdidas têm motivo: desmarque Vencida para escolher." : withReason ? "Com motivo escolhido, as cotações Vencidas ficam de fora." : "Sem escolha, vale qualquer motivo."}
                </p>
            </div>

            <div className="space-y-2">
                <span className="text-sm font-medium leading-none" id={`${id}-produto`}>
                    Produto cotado
                </span>
                <RuleProductsField value={value.productIds ?? []} onChange={(productIds) => set({ productIds })} disabled={disabled} label="Produtos cotados" hint="Sem produto, vale qualquer um. Com produtos, entra quem cotou qualquer um deles." />
            </div>

            <div className="space-y-2" role="group" aria-labelledby={`${id}-valor`}>
                <span className="text-sm font-medium leading-none" id={`${id}-valor`}>
                    Valor da cotação
                </span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                        <label className="text-xs font-medium" htmlFor={`${id}-de`}>
                            De R$
                        </label>
                        <MoneyInput id={`${id}-de`} allowEmpty value={value.valor?.de ?? null} onChange={(de) => setRange({ de })} disabled={disabled} placeholder="0,00" className="w-full" />
                    </div>
                    <div className="space-y-1.5">
                        <label className="text-xs font-medium" htmlFor={`${id}-ate`}>
                            Até R$
                        </label>
                        <MoneyInput id={`${id}-ate`} allowEmpty value={value.valor?.ate ?? null} onChange={(ate) => setRange({ ate })} disabled={disabled} placeholder="Sem limite" className="w-full" aria-invalid={Boolean(invalidRange)} />
                        <FieldMessage message={invalidRange} />
                    </div>
                </div>
            </div>
        </div>
    )
}
