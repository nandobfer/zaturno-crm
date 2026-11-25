"use client"

import { useEffect, useState } from "react"

/** Hora atual que se renova a cada `intervalMs` (um relógio só para a tela, não um por item). */
export function useNow(intervalMs: number): Date {
    const [now, setNow] = useState(() => new Date())
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), intervalMs)
        return () => clearInterval(timer)
    }, [intervalMs])
    return now
}
