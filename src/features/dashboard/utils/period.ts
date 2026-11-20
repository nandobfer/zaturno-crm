/**
 * Períodos do dashboard (FR-062) e o período anterior de MESMO tamanho para a tendência (FR-063).
 * Dias em Brasília (UTC−3 fixo). "Todo o período" não tem comparação.
 */

export const PERIODS = ["todo", "hoje", "7d", "30d", "mes", "personalizado"] as const
export type PeriodId = (typeof PERIODS)[number]

export const PERIOD_LABEL: Record<PeriodId, string> = {
    todo: "Todo o período",
    hoje: "Hoje",
    "7d": "7 dias",
    "30d": "30 dias",
    mes: "Este mês",
    personalizado: "Personalizado",
}

export interface ResolvedPeriod {
    inicio: Date | null
    fim: Date
    anterior: { inicio: Date; fim: Date } | null
}

const OFFSET_MS = -3 * 3_600_000
const DAY_MS = 86_400_000

/** Início do dia (00:00 em Brasília) que contém `date`. */
export function startOfDayBr(date: Date): Date {
    const local = new Date(date.getTime() + OFFSET_MS)
    return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - OFFSET_MS)
}

function withPrevious(inicio: Date, fim: Date): ResolvedPeriod {
    const size = fim.getTime() - inicio.getTime()
    return { inicio, fim, anterior: { inicio: new Date(inicio.getTime() - size), fim: new Date(inicio.getTime()) } }
}

export function resolvePeriod(input: { periodo?: PeriodId; de?: Date | null; ate?: Date | null }, now = new Date()): ResolvedPeriod {
    const today = startOfDayBr(now)
    switch (input.periodo ?? "30d") {
        case "todo":
            return { inicio: null, fim: now, anterior: null }
        case "hoje":
            return withPrevious(today, now)
        case "7d":
            return withPrevious(new Date(today.getTime() - 6 * DAY_MS), now)
        case "30d":
            return withPrevious(new Date(today.getTime() - 29 * DAY_MS), now)
        case "mes": {
            const local = new Date(now.getTime() + OFFSET_MS)
            const first = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - OFFSET_MS)
            return withPrevious(first, now)
        }
        case "personalizado": {
            // Datas trocadas (ex.: link editado) valem como o mesmo intervalo na ordem certa.
            const [de, ate] = input.de && input.ate && input.de > input.ate ? [input.ate, input.de] : [input.de, input.ate]
            if (!de) return { inicio: null, fim: ate ?? now, anterior: null }
            const fim = ate ? new Date(startOfDayBr(ate).getTime() + DAY_MS - 1) : now
            return withPrevious(startOfDayBr(de), fim)
        }
    }
}
