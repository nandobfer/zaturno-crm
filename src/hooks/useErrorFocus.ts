"use client"

import { useCallback, useRef } from "react"
import { focusFirstError } from "@/lib/forms/focus-first-error"

/**
 * Foco no primeiro campo com erro dentro do formulário (#76). Ligue `ref` no `<form>` (ou no
 * contêiner) e chame `focusError` no `onInvalid` do `handleSubmit`, depois de um `trigger` que
 * falhou ou de aplicar erros do servidor.
 */
export function useErrorFocus<T extends HTMLElement = HTMLFormElement>() {
    const ref = useRef<T>(null)
    const focusError = useCallback(() => focusFirstError(ref.current), [])
    return { ref, focusError }
}
