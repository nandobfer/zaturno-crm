"use client"

import * as React from "react"
import { BANKING_MAX_DIGITS, applyBankingEdit, caretFromRightDigits, formatNumberBR, parseBankingInputBR, parsePastedAmountBR, type BankingEditAction } from "@/lib/format"
import { hasRejectedNumberChars } from "@/lib/number-mask"

type InputHandlers = Pick<React.InputHTMLAttributes<HTMLInputElement>, "onFocus" | "onBlur" | "onMouseDown" | "onMouseUp" | "onKeyDown" | "onPaste" | "readOnly" | "disabled">

interface UseBankingInputOptions extends InputHandlers {
    value: number | null | undefined
    onChange: (value: number | null) => void
    decimals: number
    ref: React.ForwardedRef<HTMLInputElement>
    /** Campo opcional: `null` aparece vazio e apagar todos os dígitos devolve `null` (não 0). */
    allowEmpty?: boolean
}

/** A seleção cobre todo o texto (colar sem número sobre tudo esvazia o campo opcional). */
function coversAll(input: HTMLInputElement): boolean {
    return Math.min(input.selectionStart ?? 0, input.selectionEnd ?? 0) === 0 && Math.max(input.selectionStart ?? 0, input.selectionEnd ?? 0) >= input.value.length
}

function keyAction(event: React.KeyboardEvent<HTMLInputElement>): BankingEditAction | "ignorar" | null {
    if (event.ctrlKey || event.metaKey || event.altKey) return null
    if (/^\d$/.test(event.key)) return { tipo: "inserir", digitos: event.key }
    if (event.key === "Backspace") return { tipo: "apagar_antes" }
    if (event.key === "Delete") return { tipo: "apagar_depois" }
    // Letras, sinais e separadores não mudam o valor (vírgula e ponto já são automáticos).
    return event.key.length === 1 ? "ignorar" : null
}

/**
 * Comportamento de edição do `MoneyInput` (digitação bancária): seleciona tudo ao entrar no campo,
 * substitui só o que está selecionado, cola valores em reais e mantém o cursor no lugar quando o
 * texto é reformatado. O `onChange` nativo fica como plano B (teclado virtual, autocompletar).
 * Com `allowEmpty`, apagar tudo (ou colar texto sem número) deixa o campo vazio (`null`); digitar 0
 * continua sendo 0. Sinal, letra ou símbolo digitado ou colado não entra e liga `rejected` (aviso
 * abaixo do campo, GO-DEV-849) até a próxima edição válida ou a saída do campo; vírgula e ponto não
 * contam (são automáticos).
 */
export function useBankingInput({ value, onChange, decimals, ref, allowEmpty = false, onFocus, onBlur, onMouseDown, onMouseUp, onKeyDown, onPaste, readOnly, disabled }: UseBankingInputOptions) {
    const inputRef = React.useRef<HTMLInputElement | null>(null)
    const pendingCaret = React.useRef<number | null>(null)
    const selectOnMouseUp = React.useRef(false)
    const [rejected, setRejected] = React.useState(false)
    const format = (next: number | null | undefined) => (allowEmpty && (next === null || next === undefined) ? "" : formatNumberBR(next || 0, decimals))
    const text = format(value)

    React.useImperativeHandle(ref, () => inputRef.current as HTMLInputElement, [])

    React.useLayoutEffect(() => {
        const input = inputRef.current
        if (pendingCaret.current === null || !input) return
        const position = caretFromRightDigits(input.value, pendingCaret.current)
        pendingCaret.current = null
        if (input === input.ownerDocument.activeElement) input.setSelectionRange(position, position)
    })

    const commit = (next: number | null, digitosADireita: number) => {
        const input = inputRef.current
        if (input && format(next) === input.value) {
            const position = caretFromRightDigits(input.value, digitosADireita)
            input.setSelectionRange(position, position)
            return
        }
        pendingCaret.current = digitosADireita
        onChange(next)
    }

    const editable = !readOnly && !disabled

    return {
        rejected,
        ref: inputRef,
        value: text,
        onFocus: (event: React.FocusEvent<HTMLInputElement>) => {
            onFocus?.(event)
            event.currentTarget.select()
        },
        onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
            setRejected(false)
            onBlur?.(event)
        },
        onMouseDown: (event: React.MouseEvent<HTMLInputElement>) => {
            onMouseDown?.(event)
            selectOnMouseUp.current = event.currentTarget !== event.currentTarget.ownerDocument.activeElement
        },
        onMouseUp: (event: React.MouseEvent<HTMLInputElement>) => {
            onMouseUp?.(event)
            // O clique que dá foco não desfaz a seleção feita no onFocus; os seguintes posicionam o cursor.
            if (selectOnMouseUp.current) event.preventDefault()
            selectOnMouseUp.current = false
        },
        onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
            onKeyDown?.(event)
            if (event.defaultPrevented || !editable) return
            const action = keyAction(event)
            if (!action) return
            event.preventDefault()
            setRejected(action === "ignorar" && hasRejectedNumberChars(event.key))
            if (action === "ignorar") return
            const input = event.currentTarget
            const result = applyBankingEdit(input.value, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, action, decimals)
            if (result) commit(allowEmpty && result.vazio ? null : result.valor, result.digitosADireita)
        },
        onPaste: (event: React.ClipboardEvent<HTMLInputElement>) => {
            onPaste?.(event)
            if (event.defaultPrevented || !editable) return
            event.preventDefault()
            const clipboard = event.clipboardData.getData("text")
            setRejected(hasRejectedNumberChars(clipboard))
            const pasted = parsePastedAmountBR(clipboard, decimals)
            if (pasted !== null) commit(pasted, 0)
            else if (allowEmpty && coversAll(event.currentTarget)) commit(null, 0)
        },
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
            const input = event.target
            setRejected(hasRejectedNumberChars(input.value))
            const digits = input.value.replace(/\D/g, "").replace(/^0+/, "")
            if (digits.length > BANKING_MAX_DIGITS) return
            pendingCaret.current = input.value.slice(input.selectionStart ?? input.value.length).replace(/\D/g, "").length
            onChange(allowEmpty && !/\d/.test(input.value) ? null : parseBankingInputBR(input.value, decimals))
        },
    }
}
