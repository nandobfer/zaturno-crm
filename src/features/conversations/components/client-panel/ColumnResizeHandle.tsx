"use client"

import { cn } from "@/lib/utils"
import type { useResizeHandle } from "../../hooks/useResizeHandle"

type ResizeHandle = ReturnType<typeof useResizeHandle>

interface ColumnResizeHandleProps {
    handle: ResizeHandle
    controls: string
    label: string
}

/** Faixa de 8px sobre a borda esquerda do painel, com a linha destacada ao passar, focar ou arrastar. */
export function ColumnResizeHandle({ handle, controls, label }: ColumnResizeHandleProps) {
    const { dragging, handleProps } = handle
    return (
        <div
            {...handleProps}
            aria-controls={controls}
            aria-label={label}
            title={`${label} (duplo clique volta ao padrão)`}
            data-dragging={dragging || undefined}
            className="group absolute inset-y-0 left-0 z-20 w-2 cursor-col-resize touch-none outline-none"
        >
            <span
                aria-hidden
                className={cn(
                    "absolute inset-y-0 left-0 w-0.5 bg-transparent transition-colors group-hover:bg-primary group-focus-visible:bg-primary",
                    dragging && "bg-primary",
                )}
            />
        </div>
    )
}
