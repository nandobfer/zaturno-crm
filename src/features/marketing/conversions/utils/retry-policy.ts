import { PROCESSING } from "../constants"

/** Espera dobrada a cada falha, até o teto, com variação de 20% para não juntar as tentativas. */
export function nextAttemptAt(failures: number, now: Date, random: () => number = Math.random): Date {
    const base = Math.min(PROCESSING.esperaInicialMs * 2 ** Math.max(0, failures - 1), PROCESSING.esperaMaximaMs)
    return new Date(now.getTime() + Math.min(PROCESSING.esperaMaximaMs, Math.round(base * (0.9 + random() * 0.2))))
}

export const exhausted = (failures: number) => failures >= PROCESSING.maxTentativas
