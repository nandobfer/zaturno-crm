"use client"

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

interface UnreadBadgeProps {
    total: number
    /** Nome do responsável quando a não lida é dele, e não de quem olha: contador cinza com tooltip. */
    ownerName: string | null
}

const BASE = "flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold transition-colors"

/** Contador de não lidas da lista: em destaque para o dono; em cinza, com "Não lida por {nome}", para os demais. */
export function UnreadBadge({ total, ownerName }: UnreadBadgeProps) {
    const text = total > 99 ? "99+" : String(total)
    if (!ownerName) {
        return (
            <span data-unread="own" className={cn(BASE, "bg-primary text-primary-foreground")} aria-label={`${total} não lidas`}>
                {text}
            </span>
        )
    }
    const label = `Não lida por ${ownerName}`
    return (
        <TooltipProvider delayDuration={150}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <span data-unread="owner" className={cn(BASE, "bg-wa-muted/25 text-wa-muted")} aria-label={`${total} ${total === 1 ? "não lida" : "não lidas"} por ${ownerName}`}>
                        {text}
                    </span>
                </TooltipTrigger>
                <TooltipContent side="left" className="text-xs">
                    {label}
                </TooltipContent>
            </Tooltip>
        </TooltipProvider>
    )
}
