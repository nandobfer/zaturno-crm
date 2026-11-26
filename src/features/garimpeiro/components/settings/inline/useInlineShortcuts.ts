import { useCallback, type KeyboardEvent } from "react"

export type InlineShortcut = "submit" | "cancel" | null

/** Atalhos do formulário inline (ZC-52): Ctrl/Cmd+Enter salva, Esc cancela. */
export function inlineShortcut(event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): InlineShortcut {
    if (event.key === "Escape" && !event.ctrlKey && !event.metaKey && !event.altKey) return "cancel"
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey) return "submit"
    return null
}

/**
 * `onKeyDown` da moldura do formulário: o atalho não sobe (Esc não fecha o que estiver por trás) e o salvar só dispara
 * quando o formulário pode ser enviado.
 */
export function useInlineShortcuts({ onSubmit, onCancel, canSubmit }: { onSubmit: () => void; onCancel: () => void; canSubmit: boolean }) {
    return useCallback(
        (event: KeyboardEvent<HTMLElement>) => {
            const shortcut = inlineShortcut(event)
            if (!shortcut) return
            event.preventDefault()
            event.stopPropagation()
            if (shortcut === "cancel") onCancel()
            else if (canSubmit) onSubmit()
        },
        [onSubmit, onCancel, canSubmit],
    )
}
