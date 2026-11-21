"use client"

import { Eye, EyeOff } from "lucide-react"

/** Olho de mostrar/ocultar a senha, no fim da caixa do campo. */
export function PasswordToggle({ visible, onToggle, controls }: { visible: boolean; onToggle: () => void; controls: string }) {
    return (
        <button
            type="button"
            onClick={onToggle}
            aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
            aria-controls={controls}
            aria-pressed={visible}
            className="-mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-icon-subtle transition-colors hover:text-default focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused"
        >
            {visible ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
        </button>
    )
}
