"use client"

import { IconButton } from "@/components/zaturno/button"
import { cn } from "@/lib/zaturno/utils"

interface AlertActionsProps {
    onResolve: () => void
    onIgnore: () => void
    /** `false` = o tipo só fecha com "Marcar como resolvido". */
    canIgnore?: boolean
    disabled?: boolean
    className?: string
}

/** "Marcar como resolvido" e "Ignorar" só com ícone, na linha do sino (alerta aberto, com `alerts.resolve`). */
export function AlertActions({ onResolve, onIgnore, canIgnore = true, disabled = false, className }: AlertActionsProps) {
    return (
        <div className={cn("flex shrink-0 gap-050", className)}>
            <IconButton icon="check" label="Marcar como resolvido" size="sm" appearance="default" disabled={disabled} onClick={onResolve} />
            {canIgnore && <IconButton icon="eye-off" label="Ignorar" size="sm" appearance="default" disabled={disabled} onClick={onIgnore} />}
        </div>
    )
}
