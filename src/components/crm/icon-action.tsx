"use client"

import type { LucideIcon } from "lucide-react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/zaturno/utils"

interface IconActionProps {
    icon: LucideIcon
    label: string
    /** Explicação mostrada quando a ação está bloqueada. */
    disabledReason?: string | null
    onClick: () => void
    tone?: "default" | "danger"
    /** Ação em andamento: mostra o spinner e bloqueia novo clique. */
    busy?: boolean
    className?: string
}

/**
 * Botão de ícone com dica. Bloqueado, continua focável (`aria-disabled`) para a dica explicar o
 * motivo — botão `disabled` não recebe foco nem hover. Montado sobre o `Button` e a `Tooltip` do DS
 * (o `IconButton` do DS só aceita ícones do registro e não mostra o motivo do bloqueio).
 */
export function IconAction({ icon: Icon, label, disabledReason, onClick, tone = "default", busy, className }: IconActionProps) {
    const blocked = Boolean(disabledReason) || Boolean(busy)
    const danger = !disabledReason && tone === "danger"
    return (
        <Tooltip content={disabledReason ?? label} delay={200}>
            <Button
                appearance={danger ? "danger-subtle" : "subtle"}
                size="sm"
                aria-label={label}
                aria-disabled={blocked || undefined}
                aria-busy={busy || undefined}
                onClick={(event) => {
                    event.stopPropagation()
                    if (!blocked) onClick()
                }}
                className={cn(
                    "w-8 px-0",
                    !danger && "text-subtlest",
                    Boolean(disabledReason) && "opacity-40",
                    className,
                )}
            >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Icon className="h-4 w-4" aria-hidden />}
            </Button>
        </Tooltip>
    )
}
