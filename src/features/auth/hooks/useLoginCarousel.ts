"use client"

import { useEffect, useState } from "react"
import { useReducedMotion } from "framer-motion"

/**
 * Foto atual do carrossel do login: avança a cada `intervalMs`, em loop. Com movimento reduzido no aparelho,
 * fica parada na primeira foto.
 */
export function useLoginCarousel(count: number, intervalMs: number): number {
    const reduceMotion = useReducedMotion()
    const [index, setIndex] = useState(0)

    useEffect(() => {
        if (reduceMotion || count < 2) return
        const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), intervalMs)
        return () => window.clearInterval(timer)
    }, [count, intervalMs, reduceMotion])

    return reduceMotion ? 0 : index
}
