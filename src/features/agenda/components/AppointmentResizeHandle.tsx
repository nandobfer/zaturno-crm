"use client"

import type { PointerEvent } from "react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

interface AppointmentResizeHandleProps {
    itemId: string
    active: boolean
    handlers: {
        onPointerDown: (event: PointerEvent<HTMLElement>) => void
        onPointerMove: (event: PointerEvent<HTMLElement>) => void
        onPointerUp: () => void
        onPointerCancel: () => void
        onLostPointerCapture: () => void
    }
}

/**
 * Alça na borda inferior do compromisso: arrastar muda só o fim. Fica irmã do botão do card (fora
 * do arraste do dnd-kit), metade para fora do card para não cobrir o rótulo, e o clique nela não
 * abre os detalhes. Só para ponteiro (decisão do dono: sem ajuste pelo teclado, a edição pelo
 * formulário cobre o teclado e o leitor de tela), por isso fica fora da árvore de acessibilidade.
 */
export function AppointmentResizeHandle({ itemId, active, handlers }: AppointmentResizeHandleProps) {
    return (
        <TooltipProvider delayDuration={150}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <div
                        {...handlers}
                        onClick={(event) => event.stopPropagation()}
                        aria-hidden="true"
                        data-testid={`appointment-resize-${itemId}`}
                        className="absolute inset-x-1 -bottom-1 z-20 flex h-2 cursor-ns-resize touch-none items-center justify-center"
                    >
                        <span className={cn("h-1 w-6 rounded-full bg-foreground/40 opacity-0 transition-opacity group-hover:opacity-100", active && "opacity-100")} />
                    </div>
                </TooltipTrigger>
                <TooltipContent side="bottom">Arraste para ajustar o fim</TooltipContent>
            </Tooltip>
        </TooltipProvider>
    )
}
