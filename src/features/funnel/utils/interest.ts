import type { LeadStage } from "../constants"

/**
 * Interesse efetivo 0–5 (FR-029): 0 para opt-out ou quem nunca respondeu; mínimo 1 se
 * respondeu; mínimo 4 com cotação aberta; teto 3 com mais de 7 dias sem movimentação e teto 2
 * com mais de 14 (redução aplicada na EXIBIÇÃO, não gravada).
 */

const DAY_MS = 86_400_000

export interface InterestInput {
    stored: number
    etapa: LeadStage
    respondeuEm: Date | string | null
    hasOpenQuote: boolean
    ultimaMovimentacaoEm: Date | string
    now?: Date
}

export function clampInterest(value: number): number {
    if (!Number.isFinite(value)) return 0
    return Math.min(5, Math.max(0, Math.round(value)))
}

export function effectiveInterest({ stored, etapa, respondeuEm, hasOpenQuote, ultimaMovimentacaoEm, now = new Date() }: InterestInput): number {
    if (etapa === "opt_out" || !respondeuEm) return 0
    let value = Math.max(1, clampInterest(stored))
    if (hasOpenQuote) value = Math.max(4, value)
    const idleDays = (now.getTime() - new Date(ultimaMovimentacaoEm).getTime()) / DAY_MS
    if (idleDays > 14) value = Math.min(value, 2)
    else if (idleDays > 7) value = Math.min(value, 3)
    return value
}
