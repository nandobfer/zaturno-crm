"use client"

import { useMemo, useSyncExternalStore } from "react"
import { brasiliaDay } from "@/features/offers/constants"
import { brasiliaMinutes } from "../utils/brasilia-time"

export interface BrasiliaNow {
    /** Dia de Brasília (`YYYY-MM-DD`). */
    day: string
    /** Minutos desde a meia-noite de Brasília. */
    minutes: number
}

const MINUTE_MS = 60_000

/** Avisa a cada virada de minuto: espera a próxima virada e depois repete de minuto em minuto. */
function subscribe(onChange: () => void) {
    let interval: ReturnType<typeof setInterval> | null = null
    const timeout = setTimeout(() => {
        onChange()
        interval = setInterval(onChange, MINUTE_MS)
    }, MINUTE_MS - (Date.now() % MINUTE_MS))
    return () => {
        clearTimeout(timeout)
        if (interval) clearInterval(interval)
    }
}

const currentMinute = () => Math.floor(Date.now() / MINUTE_MS)

/**
 * Relógio de Brasília que muda a cada virada de minuto. É `null` no servidor e na hidratação (só é
 * lido no cliente), então não há divergência de hidratação.
 */
export function useBrasiliaNow(): BrasiliaNow | null {
    const minute = useSyncExternalStore(subscribe, currentMinute, () => null)
    return useMemo(() => {
        if (minute === null) return null
        const now = new Date(minute * MINUTE_MS)
        return { day: brasiliaDay(now), minutes: brasiliaMinutes(now) }
    }, [minute])
}
