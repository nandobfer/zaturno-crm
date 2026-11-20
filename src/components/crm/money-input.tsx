"use client"

import * as React from "react"
import { BoxInput, type BoxInputProps } from "@/components/crm/box-input"
import { formatNumberBR } from "@/lib/format"
import { cn } from "@/lib/zaturno/utils"
import { RejectedInputHint } from "./rejected-input-hint"
import { useBankingInput } from "./use-banking-input"

interface MoneyInputBaseProps extends Omit<BoxInputProps, "value" | "onChange" | "type" | "prefix"> {
    value: number | null | undefined
    /** Prefixo à esquerda (padrão: R$). */
    prefix?: string
    decimals?: number
    /**
     * Valor mínimo aceito (ex.: piso de preço). Mostra "Mínimo R$ X" abaixo do campo e, abaixo dele,
     * marca o campo como inválido com `minMessage`. Sem `min`, o campo não muda. Campo vazio
     * (`allowEmpty`) não é marcado: obrigatoriedade é do schema.
     */
    min?: number
    minMessage?: string
}

/**
 * Padrão: sempre um número (`null` aparece 0,00; apagar tudo = 0). Com `allowEmpty` (valor opcional
 * em que vazio ≠ 0): `null` aparece vazio e apagar todos os dígitos devolve `null`; digitar 0 é 0.
 */
export type MoneyInputProps = MoneyInputBaseProps & ({ allowEmpty?: false; onChange: (value: number) => void } | { allowEmpty: true; onChange: (value: number | null) => void })

/**
 * Campo monetário com digitação "bancária" — cópia do campo de valor do formulário de proposta do
 * Smart Desk (`MarketProposalDialog`): prefixo "R$", `formatNumberBR` na exibição e
 * `parseBankingInputBR` na digitação (os dígitos entram pelos centavos). Ao entrar no campo o valor
 * vem selecionado; digitar, colar ou apagar sobre a seleção substitui só o que está selecionado
 * (`useBankingInput`). `allowEmpty` permite deixar o campo vazio (`null`). Sinal ou letra digitado ou
 * colado não entra e mostra um aviso abaixo do campo (GO-DEV-849).
 */
export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(({ value, onChange, allowEmpty, prefix = "R$", decimals = 2, min, minMessage, className, onFocus, onBlur, onMouseDown, onMouseUp, onKeyDown, onPaste, ...props }, ref) => {
    const emit = (next: number | null) => (allowEmpty ? (onChange as (value: number | null) => void)(next) : (onChange as (value: number) => void)(next ?? 0))
    const { rejected, ...banking } = useBankingInput({ value, onChange: emit, allowEmpty, decimals, ref, onFocus, onBlur, onMouseDown, onMouseUp, onKeyDown, onPaste, readOnly: props.readOnly, disabled: props.disabled })
    const empty = allowEmpty && (value === null || value === undefined)
    const below = min !== undefined && !empty && (value ?? 0) + 1e-9 < min
    const field = (
        <div>
            <BoxInput
                type="text"
                inputMode="decimal"
                prefix={prefix}
                className={className}
                inputClassName="font-mono"
                {...props}
                {...banking}
                {...(below ? { "aria-invalid": true } : {})}
            />
            <RejectedInputHint show={rejected} />
        </div>
    )
    if (min === undefined) return field
    return (
        <div className="space-y-1">
            {field}
            <p className={cn("text-xs", below ? "font-medium text-danger" : "text-subtlest")} role={below ? "alert" : undefined}>
                {below ? (minMessage ?? `O valor mínimo é ${prefix} ${formatNumberBR(min, decimals)}.`) : `Mínimo ${prefix} ${formatNumberBR(min, decimals)}`}
            </p>
        </div>
    )
})
MoneyInput.displayName = "MoneyInput"
