"use client"

import { Controller, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form"
import { DatePicker } from "@/components/crm/date-picker"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { OptionTabs } from "@/components/crm/option-tabs"
import { TextField } from "@/components/zaturno/text-field"
import { AI_BILLING_CURRENCIES, type AiBillingCurrency, type AiKeyBilling } from "@/features/ai-billing/schemas"

/** Campos de cada modalidade do plano de cobrança (ZC-63, portado do Opex OPE-203). Os erros vêm do mesmo schema Zod da API. */

type Errors = FieldErrors<Record<string, unknown>>
const errorOf = (errors: Errors, name: string) => (errors[name]?.message as string | undefined) ?? undefined
const CURRENCY_OPTIONS = AI_BILLING_CURRENCIES.map((value) => ({ value, label: value === "USD" ? "US$ (dólar)" : "R$ (real)" }))
const prefixOf = (currency: AiBillingCurrency) => (currency === "USD" ? "US$" : "R$")
/** Número do campo: vazio = `null` (o schema diz o que falta, nunca vira zero). */
const toNumber = (value: unknown) => (value === "" || value === null || value === undefined ? null : Number(value))
/** Número obrigatório: vazio vira `NaN`, recusado pelo schema com a mensagem do campo. */
const toRequiredNumber = (value: unknown) => (value === "" || value === null || value === undefined ? Number.NaN : Number(value))

interface FieldsProps {
    control: Control<AiKeyBilling>
    register: UseFormRegister<AiKeyBilling>
    errors: Errors
}

function CurrencyTabs({ control, name, id }: { control: Control<AiKeyBilling>; name: "currency" | "paidCurrency"; id: string }) {
    return <Controller control={control} name={name as never} render={({ field }) => <OptionTabs id={id} options={CURRENCY_OPTIONS} value={(field.value as AiBillingCurrency) ?? "USD"} onChange={field.onChange} className="w-full" />} />
}

function DateField({ control, name, id, label, error, hint }: { control: Control<AiKeyBilling>; name: "startsAt" | "expiresAt" | "exhaustedAt"; id: string; label: string; error?: string; hint: string }) {
    return (
        <Field id={id} label={label} error={error} hint={hint}>
            <Controller control={control} name={name as never} render={({ field }) => <DatePicker id={id} value={(field.value as string | null) ?? ""} onChange={(value) => field.onChange(value || null)} placeholder="Sem data" className="w-full" />} />
        </Field>
    )
}

export function SubscriptionFields({ control, register, errors, currency }: FieldsProps & { currency: AiBillingCurrency }) {
    return (
        <div className={FORM_GRID}>
            <Field id="billing-currency" label="Moeda" required>
                <CurrencyTabs control={control} name="currency" id="billing-currency" />
            </Field>
            <TextField id="billing-amount" label="Mensalidade" isRequired type="number" inputMode="decimal" min={0} step="0.01" prefix={prefixOf(currency)} error={errorOf(errors, "amount")} {...register("amount" as never, { setValueAs: toRequiredNumber })} />
            <TextField
                id="billing-renewal"
                label="Dia de renovação"
                isRequired
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
                step={1}
                helperText="Dia do mês em que a assinatura renova (31 vira o último dia nos meses mais curtos)"
                error={errorOf(errors, "renewalDay")}
                {...register("renewalDay" as never, { setValueAs: toRequiredNumber })}
            />
            <TextField
                id="billing-iof"
                label="IOF/spread (%)"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.01"
                placeholder="Sem IOF"
                helperText="Opcional: somado à mensalidade (ex.: cartão em reais numa assinatura em dólar)"
                error={errorOf(errors, "iofPercent")}
                {...register("iofPercent" as never, { setValueAs: toNumber })}
            />
        </div>
    )
}

export function CreditsFields({ control, register, errors, paidCurrency }: FieldsProps & { paidCurrency: AiBillingCurrency }) {
    return (
        <div className={FORM_GRID}>
            <TextField id="billing-face" label="Valor de face (US$)" isRequired type="number" inputMode="decimal" min={0} step="0.01" prefix="US$" error={errorOf(errors, "faceValueUsd")} {...register("faceValueUsd" as never, { setValueAs: toRequiredNumber })} />
            <Field id="billing-paid-currency" label="Moeda do pagamento" required>
                <CurrencyTabs control={control} name="paidCurrency" id="billing-paid-currency" />
            </Field>
            <TextField
                id="billing-paid"
                label="Valor pago"
                isRequired
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                prefix={prefixOf(paidCurrency)}
                helperText="0 quando os créditos foram concedidos"
                error={errorOf(errors, "paidAmount")}
                {...register("paidAmount" as never, { setValueAs: toRequiredNumber })}
            />
            <DateField control={control} name="startsAt" id="billing-starts" label="Início" hint="Vazio = a data em que o plano foi salvo" error={errorOf(errors, "startsAt")} />
            <DateField control={control} name="expiresAt" id="billing-expires" label="Validade" hint="Depois dela, as chamadas usam o custo de tabela" error={errorOf(errors, "expiresAt")} />
            <DateField control={control} name="exhaustedAt" id="billing-exhausted" label="Esgotado em" hint="Opcional: registre quando o uso fora do CRM esgotou os créditos" error={errorOf(errors, "exhaustedAt")} />
        </div>
    )
}
