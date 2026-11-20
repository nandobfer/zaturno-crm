"use client"

import * as React from "react"
import { BoxInput, type BoxInputProps } from "@/components/crm/box-input"
import { caretFromRightDigits } from "@/lib/format"
import { hasRejectedNumberChars, maskNumberTextBR, pastedNumberTextBR, type NumberMaskDecimals } from "@/lib/number-mask"
import { RejectedInputHint } from "./rejected-input-hint"

interface NumberInputProps extends Omit<BoxInputProps, "prefix" | "value" | "onChange" | "type" | "inputMode"> {
    /** Texto pt-BR do campo ("3.500", "12,5"); vazio = sem valor. */
    value: string
    onChange: (value: string) => void
    /** 0 = inteiro (sem vírgula); 2 = decimal (até 2 casas). */
    decimais: NumberMaskDecimals
}

const digitsAfter = (text: string, position: number) => text.slice(position).replace(/\D/g, "").length

/**
 * Campo de quantidade com máscara pt-BR (GO-DEV-764): aceita só dígitos e vírgula, coloca o ponto
 * de milhar ao digitar e recusa sinal de menos, letras e notação científica (ao digitar e ao colar),
 * avisando abaixo do campo (GO-DEV-849). O valor recebido aparece como veio (um valor antigo fora da
 * regra continua visível até a correção).
 */
export const NumberInput = React.forwardRef<HTMLInputElement, NumberInputProps>(({ value, onChange, decimais, onPaste, onBlur, ...props }, ref) => {
    const inputRef = React.useRef<HTMLInputElement | null>(null)
    const pendingCaret = React.useRef<number | null>(null)
    const [rejected, setRejected] = React.useState(false)

    React.useImperativeHandle(ref, () => inputRef.current as HTMLInputElement, [])

    React.useLayoutEffect(() => {
        const input = inputRef.current
        if (pendingCaret.current === null || !input) return
        const position = caretFromRightDigits(input.value, pendingCaret.current)
        pendingCaret.current = null
        if (input === input.ownerDocument.activeElement) input.setSelectionRange(position, position)
    })

    const commit = (next: string, digitosADireita: number) => {
        pendingCaret.current = digitosADireita
        onChange(next)
    }

    return (
        <div>
            <BoxInput
                ref={inputRef}
                type="text"
                inputMode={decimais === 0 ? "numeric" : "decimal"}
                autoComplete="off"
                {...props}
                value={value}
                onChange={(event) => {
                    const input = event.target
                    setRejected(hasRejectedNumberChars(input.value))
                    commit(maskNumberTextBR(input.value, decimais), digitsAfter(input.value, input.selectionStart ?? input.value.length))
                }}
                onPaste={(event) => {
                    onPaste?.(event)
                    if (event.defaultPrevented || props.readOnly || props.disabled) return
                    event.preventDefault()
                    const input = event.currentTarget
                    const start = input.selectionStart ?? input.value.length
                    const end = input.selectionEnd ?? input.value.length
                    const after = input.value.slice(end)
                    const text = event.clipboardData.getData("text")
                    setRejected(hasRejectedNumberChars(text))
                    const pasted = pastedNumberTextBR(text, decimais)
                    commit(maskNumberTextBR(`${input.value.slice(0, start)}${pasted}${after}`, decimais), after.replace(/\D/g, "").length)
                }}
                onBlur={(event) => {
                    setRejected(false)
                    onBlur?.(event)
                }}
            />
            <RejectedInputHint show={rejected} />
        </div>
    )
})
NumberInput.displayName = "NumberInput"
