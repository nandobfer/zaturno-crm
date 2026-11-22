"use client"

import { useState } from "react"
import { ShieldAlert } from "lucide-react"
import { toast } from "sonner"
import { IconButton } from "@/components/zaturno/button"

/** O valor do token pessoal, que aparece UMA vez: copiar e o aviso de uso. */
export function PersonalTokenReveal({ token }: { token: string }) {
    const [copied, setCopied] = useState(false)
    const copy = async () => {
        await navigator.clipboard.writeText(token)
        setCopied(true)
        toast.success("Token copiado.")
    }
    return (
        <>
            <div className="flex items-center gap-2 rounded-md border border-default bg-neutral p-2">
                <code className="min-w-0 flex-1 break-all font-mono text-xs" data-testid="personal-token-value">
                    {token}
                </code>
                <IconButton icon={copied ? "check" : "copy"} label="Copiar token" appearance="default" size="sm" onClick={() => void copy()} />
            </div>
            <p className="flex items-start gap-2 text-xs text-subtle">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-icon-warning" aria-hidden />
                <span>
                    Ele não será mostrado de novo. O agente que usar este token age como você, com as suas permissões: entregue só ao agente de sua confiança e
                    revogue quando não usar mais.
                </span>
            </p>
        </>
    )
}
