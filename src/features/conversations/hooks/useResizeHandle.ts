"use client"

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { clampWidth, RESIZE_STEP, RESIZE_STEP_LARGE, type WidthBounds } from "../utils/client-panel-width"

interface UseResizeHandleOptions {
    /** Largura atual do painel, já dentro dos limites. */
    width: number
    bounds: WidthBounds
    onChange: (width: number) => void
    /** Duplo clique: volta à largura inicial. */
    onReset: () => void
}

/**
 * Divisor arrastável à ESQUERDA de um painel (GO-DEV-900): puxar para a esquerda alarga o painel.
 * Ponteiro (mouse, toque, caneta), teclado (setas ±16px, Shift ±64px, Home = máxima, End = mínima)
 * e duplo clique para a largura inicial. O arraste ouve a janela, então segue fora do divisor.
 */
export function useResizeHandle({ width, bounds, onChange, onReset }: UseResizeHandleOptions) {
    const [dragging, setDragging] = useState(false)
    const latest = useRef({ bounds, onChange })
    useEffect(() => {
        latest.current = { bounds, onChange }
    })
    const stopRef = useRef<(() => void) | null>(null)
    useEffect(() => () => stopRef.current?.(), [])

    const onPointerDown = (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0) return
        event.preventDefault()
        if (typeof event.currentTarget.setPointerCapture === "function") {
            try {
                event.currentTarget.setPointerCapture(event.pointerId)
            } catch {
                // Sem captura, a janela continua ouvindo o movimento.
            }
        }
        const startX = event.clientX
        const startWidth = width
        const move = (moveEvent: globalThis.PointerEvent) => {
            const { bounds: current, onChange: change } = latest.current
            change(clampWidth(startWidth + (startX - moveEvent.clientX), current))
        }
        const stop = () => {
            window.removeEventListener("pointermove", move)
            window.removeEventListener("pointerup", stop)
            window.removeEventListener("pointercancel", stop)
            stopRef.current = null
            setDragging(false)
        }
        window.addEventListener("pointermove", move)
        window.addEventListener("pointerup", stop)
        window.addEventListener("pointercancel", stop)
        stopRef.current = stop
        setDragging(true)
    }

    const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
        const step = event.shiftKey ? RESIZE_STEP_LARGE : RESIZE_STEP
        const next =
            event.key === "ArrowLeft" ? width + step
            : event.key === "ArrowRight" ? width - step
            : event.key === "Home" ? bounds.max
            : event.key === "End" ? bounds.min
            : null
        if (next === null) return
        event.preventDefault()
        onChange(clampWidth(next, bounds))
    }

    return {
        dragging,
        handleProps: {
            role: "separator" as const,
            tabIndex: 0,
            "aria-orientation": "vertical" as const,
            "aria-valuenow": width,
            "aria-valuemin": bounds.min,
            "aria-valuemax": bounds.max,
            onPointerDown,
            onKeyDown,
            onDoubleClick: onReset,
        },
    }
}
