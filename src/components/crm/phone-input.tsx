"use client"

import * as React from "react"
import { BoxInput, type BoxInputProps } from "@/components/crm/box-input"
import { caretFromRightDigits } from "@/lib/format"
import { maskPhoneBR } from "@/lib/phone-mask"

type PhoneInputProps = Omit<BoxInputProps, "type" | "inputMode" | "prefix">

const digitsAfter = (text: string, position: number) => text.slice(position).replace(/\D/g, "").length

/**
 * Campo de telefone brasileiro com máscara ao digitar e ao colar (GO-DEV-831). Funciona com o
 * `register` do react-hook-form: o texto mascarado vai no próprio evento, e o cursor fica junto do
 * dígito em que estava. O valor recebido aparece como veio até a próxima digitação.
 */
export const PhoneInput = React.forwardRef<HTMLInputElement, PhoneInputProps>(({ onChange, ...props }, ref) => (
    <BoxInput
        ref={ref}
        type="text"
        inputMode="tel"
        autoComplete="off"
        {...props}
        onChange={(event) => {
            const input = event.target
            const inputType = (event.nativeEvent as InputEvent).inputType ?? ""
            const masked = maskPhoneBR(input.value, /^insertFrom(Paste|Drop)$/.test(inputType))
            if (masked !== input.value) {
                const position = caretFromRightDigits(masked, digitsAfter(input.value, input.selectionStart ?? input.value.length))
                input.value = masked
                if (input === input.ownerDocument.activeElement) input.setSelectionRange(position, position)
            }
            onChange?.(event)
        }}
    />
))
PhoneInput.displayName = "PhoneInput"
