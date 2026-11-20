/**
 * Horário comercial (research R13): segunda a sexta, 08:00–18:00, fuso `America/Sao_Paulo`
 * (UTC−3 fixo — o Brasil não tem horário de verão desde 2019). Sem feriados neste escopo.
 */

const OFFSET_MS = -3 * 3_600_000
const START_HOUR = 8
const END_HOUR = 18
export const BUSINESS_MINUTES_PER_DAY = (END_HOUR - START_HOUR) * 60
const MINUTE = 60_000
const DAY = 86_400_000

/** Data "local" (campos UTC representam o relógio de Brasília). */
const toLocal = (date: Date) => new Date(date.getTime() + OFFSET_MS)
const fromLocal = (local: Date) => new Date(local.getTime() - OFFSET_MS)

const isWeekday = (local: Date) => {
    const day = local.getUTCDay()
    return day !== 0 && day !== 6
}

function localDayBounds(local: Date): [number, number] {
    const base = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
    return [base + START_HOUR * 3_600_000, base + END_HOUR * 3_600_000]
}

/** Minutos comerciais entre duas datas (0 se `end <= start`). */
export function businessMinutesBetween(start: Date, end: Date): number {
    if (end.getTime() <= start.getTime()) return 0
    const from = toLocal(start).getTime()
    const to = toLocal(end).getTime()
    let total = 0
    let dayStart = Date.UTC(new Date(from).getUTCFullYear(), new Date(from).getUTCMonth(), new Date(from).getUTCDate())
    while (dayStart <= to) {
        const local = new Date(dayStart)
        if (isWeekday(local)) {
            const [open, close] = localDayBounds(local)
            const a = Math.max(open, from)
            const b = Math.min(close, to)
            if (b > a) total += (b - a) / MINUTE
        }
        dayStart += DAY
    }
    return Math.floor(total)
}

/** Soma `days` dias úteis mantendo o horário (para prazos como "2 dias úteis"). */
export function addBusinessDays(date: Date, days: number): Date {
    const local = toLocal(date)
    let remaining = days
    while (remaining > 0) {
        local.setUTCDate(local.getUTCDate() + 1)
        if (isWeekday(local)) remaining -= 1
    }
    return fromLocal(local)
}

/** Está em horário comercial agora? */
export function isBusinessTime(date: Date): boolean {
    const local = toLocal(date)
    if (!isWeekday(local)) return false
    const [open, close] = localDayBounds(local)
    return local.getTime() >= open && local.getTime() < close
}

/** Próximo início do horário comercial depois de `date` (fora do expediente), em horário de Brasília. */
export function nextBusinessStart(date: Date): Date {
    const local = toLocal(date)
    const [open] = localDayBounds(local)
    if (isWeekday(local) && local.getTime() < open) return fromLocal(new Date(open))
    const next = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1))
    while (!isWeekday(next)) next.setUTCDate(next.getUTCDate() + 1)
    return fromLocal(new Date(localDayBounds(next)[0]))
}

/**
 * Como dizer ao cliente quando o próximo expediente começa: "hoje", "amanhã", o dia da semana
 * ("na segunda") e a hora ("8h"), no relógio de Brasília.
 */
export function describeBusinessStart(from: Date, start: Date): { dia: string; hora: string } {
    const a = toLocal(from)
    const b = toLocal(start)
    const dayA = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate())
    const dayB = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate())
    const diff = Math.round((dayB - dayA) / DAY)
    const weekday = ["no domingo", "na segunda", "na terça", "na quarta", "na quinta", "na sexta", "no sábado"][b.getUTCDay()]!
    const dia = diff === 0 ? "hoje" : diff === 1 ? "amanhã" : weekday
    const minutes = b.getUTCMinutes()
    return { dia, hora: `${b.getUTCHours()}h${minutes ? String(minutes).padStart(2, "0") : ""}` }
}
