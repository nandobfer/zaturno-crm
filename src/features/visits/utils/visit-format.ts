/** Formatos da visita (issue #51, puro). */

/** Duração em minutos inteiros entre o check-in e o check-out (nunca negativa). */
export function visitDurationMinutes(checkinEm: Date | string, checkoutEm: Date | string): number {
    return Math.max(0, Math.round((new Date(checkoutEm).getTime() - new Date(checkinEm).getTime()) / 60_000))
}

/** "45 min", "1 h", "1 h 20 min". */
export function durationLabel(minutes: number | null | undefined): string {
    if (minutes === null || minutes === undefined) return "—"
    if (minutes < 60) return `${minutes} min`
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return rest ? `${hours} h ${rest} min` : `${hours} h`
}

/** Id de 24 caracteres hexadecimais gerado no aparelho (formato ObjectId: segundos + aleatório). */
export function newObjectId(now: number = Date.now()): string {
    const seconds = Math.floor(now / 1000).toString(16).padStart(8, "0")
    const bytes = new Uint8Array(8)
    globalThis.crypto.getRandomValues(bytes)
    return seconds + Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
}
