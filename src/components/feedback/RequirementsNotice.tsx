"use client"

import { AlertTriangle } from "lucide-react"

export interface RequirementLink {
    key: string
    label: string
    onClick: () => void
}

/**
 * Aviso do que falta para ligar um agente (Vendedor, Classificador): a mensagem e um link para cada
 * pendência levar à aba ou tela certa. A animação de entrada/saída fica com quem usa.
 */
export function RequirementsNotice({ message, links }: { message: string; links: readonly RequirementLink[] }) {
    return (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200" role="status">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
                <p>{message}</p>
                <div className="mt-1 flex flex-wrap gap-2">
                    {links.map((link) => (
                        <button key={link.key} type="button" className="text-xs font-medium underline" onClick={link.onClick}>
                            {link.label}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    )
}
