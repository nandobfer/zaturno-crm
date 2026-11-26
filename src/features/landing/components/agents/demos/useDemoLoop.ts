"use client"

import { useEffect, useRef, useState } from "react"
import { useInView, useReducedMotion } from "framer-motion"

export const DEMO_STEP_MS = 1200
export const DEMO_HOLD_MS = 3200

/**
 * Passo atual de uma demonstração das páginas dos agentes (ZC-58), de 0 a `total` (quantos itens já apareceram).
 * Avança só com a demo na tela (pausa fora dela), segura o quadro final e recomeça; os timers são limpos ao sair. Com
 * movimento reduzido, fica parada no estado final.
 */
export function useDemoLoop<T extends Element = HTMLElement>(total: number, { stepMs = DEMO_STEP_MS, holdMs = DEMO_HOLD_MS } = {}) {
    const ref = useRef<T>(null)
    const inView = useInView(ref, { amount: 0.3 })
    const reduced = useReducedMotion() === true
    const [step, setStep] = useState(0)
    const playing = inView && !reduced

    useEffect(() => {
        if (!playing) return
        const timer = setTimeout(() => setStep((current) => (current >= total ? 0 : current + 1)), step >= total ? holdMs : stepMs)
        return () => clearTimeout(timer)
    }, [playing, step, total, stepMs, holdMs])

    return { ref, step: reduced ? total : Math.min(step, total), playing, reduced }
}
