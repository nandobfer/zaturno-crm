"use client"

import { useState } from "react"
import { toast } from "sonner"
import { IconButton } from "@/components/zaturno/button"

/** Texto pronto para colar em outro lugar (código, link, credencial), com o botão de copiar. */
export function CopyBlock({ value, label }: { value: string; label: string }) {
    const [copied, setCopied] = useState(false)
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(value)
            setCopied(true)
            toast.success("Copiado")
        } catch {
            toast.error("Não foi possível copiar. Selecione o texto e copie.")
        }
    }
    return (
        <div className="flex items-start gap-2 rounded-md border border-default bg-neutral p-2">
            <pre className="max-h-64 min-w-0 flex-1 overflow-auto whitespace-pre-wrap wrap-anywhere font-mono text-xs" aria-label={label}>
                {value}
            </pre>
            <IconButton icon={copied ? "check" : "copy"} label={`Copiar ${label.toLowerCase()}`} appearance="default" size="sm" onClick={() => void copy()} />
        </div>
    )
}
