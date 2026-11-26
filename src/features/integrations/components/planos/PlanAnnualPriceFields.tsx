"use client"

import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { MoneyInput } from "@/components/crm/money-input"
import { annualMonthlyFromTotal, annualTotalFromMonthly } from "@/features/plans/utils/annual-price"

interface PlanAnnualPriceFieldsProps {
    monthly: number
    total: number
    onChange: (value: { precoAnualMensal: number; precoAnualTotal: number }) => void
    monthlyError?: string
    totalError?: string
}

/** Plano anual: "por mês no anual" e "total do ano" ligados — digitar um calcula o outro (×12 ou ÷12, 2 casas). */
export function PlanAnnualPriceFields({ monthly, total, onChange, monthlyError, totalError }: PlanAnnualPriceFieldsProps) {
    return (
        <fieldset className="flex min-w-0 flex-col gap-100">
            <legend className="mb-075 text-body-small font-semibold text-default">Plano anual</legend>
            <div className={FORM_GRID}>
                <Field id="plan-preco-anual-mensal" label="Por mês no anual" required error={monthlyError}>
                    <MoneyInput
                        id="plan-preco-anual-mensal"
                        value={monthly}
                        onChange={(value) => onChange({ precoAnualMensal: value, precoAnualTotal: annualTotalFromMonthly(value) })}
                    />
                </Field>
                <Field id="plan-preco-anual-total" label="Total do ano" required error={totalError}>
                    <MoneyInput
                        id="plan-preco-anual-total"
                        value={total}
                        onChange={(value) => onChange({ precoAnualMensal: annualMonthlyFromTotal(value), precoAnualTotal: value })}
                    />
                </Field>
            </div>
        </fieldset>
    )
}
