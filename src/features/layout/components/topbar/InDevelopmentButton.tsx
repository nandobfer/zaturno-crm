"use client"

import type { LucideIcon } from "lucide-react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"

interface InDevelopmentButtonProps {
    label: string
    icon: LucideIcon
}

/**
 * Recurso da barra que ainda não existe (notificações e ajuda — #188): esmaecido, com a dica
 * "(em desenvolvimento)", e não faz nada. `aria-disabled` (e não `disabled`) para a dica abrir no foco.
 */
export function InDevelopmentButton({ label, icon: Icon }: InDevelopmentButtonProps) {
    const hint = `${label} (em desenvolvimento)`
    return (
        <TooltipProvider delayDuration={150}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <button
                        type="button"
                        aria-disabled="true"
                        aria-label={hint}
                        onClick={(event) => event.preventDefault()}
                        className="flex h-9 w-9 shrink-0 cursor-not-allowed items-center justify-center rounded-[6px] text-muted-foreground opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    </button>
                </TooltipTrigger>
                <TooltipContent>{hint}</TooltipContent>
            </Tooltip>
        </TooltipProvider>
    )
}
