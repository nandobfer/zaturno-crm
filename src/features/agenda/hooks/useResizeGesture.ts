"use client"

import { useRef, useState, type PointerEvent } from "react"

interface ResizeGestureOptions {
    /** Fim do gesto (soltar, cancelar ou perder a captura), com o deslocamento vertical total em px. */
    onEnd: (deltaPx: number) => void
}

/**
 * Gesto de ajuste pela borda: captura o ponteiro na alça (o arraste do card não "rouba" o gesto),
 * devolve o deslocamento contínuo enquanto arrasta e encerra uma única vez.
 */
export function useResizeGesture({ onEnd }: ResizeGestureOptions) {
    const [deltaPx, setDeltaPx] = useState<number | null>(null)
    const start = useRef<number | null>(null)
    const delta = useRef(0)

    const finish = () => {
        if (start.current === null) return
        start.current = null
        setDeltaPx(null)
        onEnd(delta.current)
    }

    const handlers = {
        onPointerDown: (event: PointerEvent<HTMLElement>) => {
            if (event.button !== 0) return
            event.stopPropagation()
            event.preventDefault()
            event.currentTarget.setPointerCapture?.(event.pointerId)
            start.current = event.clientY
            delta.current = 0
            setDeltaPx(0)
        },
        onPointerMove: (event: PointerEvent<HTMLElement>) => {
            if (start.current === null) return
            delta.current = event.clientY - start.current
            setDeltaPx(delta.current)
        },
        onPointerUp: finish,
        onPointerCancel: finish,
        onLostPointerCapture: finish,
    }

    return { resizing: deltaPx !== null, deltaPx: deltaPx ?? 0, handlers }
}
