/**
 * Ciclo do plano da empresa (ZC-12). Módulo PURO. As contas de mês são feitas no relógio de Brasília (UTC−3 fixo,
 * sem horário de verão desde 2019), para o resultado não depender do fuso do servidor (a Vercel roda em UTC).
 *
 * - Janelas mensais sempre contadas a partir da entrada (`desde`), nunca encadeadas: quem entrou no dia 31 vira no
 *   último dia dos meses curtos e volta ao dia 31 nos meses longos.
 * - Janela diária: blocos de 24 h a partir do horário de entrada; semanal: blocos de 7 dias, do mesmo jeito.
 * - Vigência: 1 mês (mensal) ou 1 ano (anual) desde a entrada, renovando em sequência.
 */

export type PlanBilling = "mensal" | "anual"

export interface PlanWindow {
    inicio: Date
    fim: Date
}

const BR_OFFSET_MS = 3 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

function daysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
}

/** `date` + `months` meses no relógio de Brasília, com o dia limitado ao último dia do mês de destino. */
export function addMonthsBr(date: Date, months: number): Date {
    const wall = new Date(date.getTime() - BR_OFFSET_MS)
    const total = wall.getUTCFullYear() * 12 + wall.getUTCMonth() + months
    const year = Math.floor(total / 12)
    const month = total - year * 12
    const day = Math.min(wall.getUTCDate(), daysInMonth(year, month))
    const result = Date.UTC(year, month, day, wall.getUTCHours(), wall.getUTCMinutes(), wall.getUTCSeconds(), wall.getUTCMilliseconds())
    return new Date(result + BR_OFFSET_MS)
}

/** Janela de `step` meses que contém `now` (antes da entrada, a primeira). */
function monthsWindow(desde: Date, now: Date, step: number): PlanWindow {
    const start = desde.getTime()
    if (now.getTime() < start) return { inicio: desde, fim: addMonthsBr(desde, step) }
    const wallStart = new Date(start - BR_OFFSET_MS)
    const wallNow = new Date(now.getTime() - BR_OFFSET_MS)
    const diff = (wallNow.getUTCFullYear() - wallStart.getUTCFullYear()) * 12 + (wallNow.getUTCMonth() - wallStart.getUTCMonth())
    let k = Math.max(0, Math.floor(diff / step) - 1)
    while (addMonthsBr(desde, (k + 1) * step).getTime() <= now.getTime()) k += 1
    while (k > 0 && addMonthsBr(desde, k * step).getTime() > now.getTime()) k -= 1
    return { inicio: addMonthsBr(desde, k * step), fim: addMonthsBr(desde, (k + 1) * step) }
}

/** Ciclo mensal atual (limites "por mês" e o "dd/mm a dd/mm" do Meu plano). */
export function monthlyWindow(desde: Date, now: Date): PlanWindow {
    return monthsWindow(desde, now, 1)
}

function fixedWindow(desde: Date, now: Date, size: number): PlanWindow {
    const start = desde.getTime()
    const k = Math.max(0, Math.floor((now.getTime() - start) / size))
    return { inicio: new Date(start + k * size), fim: new Date(start + (k + 1) * size) }
}

/** Janela de 24 h atual (limite "por dia"). */
export function dailyWindow(desde: Date, now: Date): PlanWindow {
    return fixedWindow(desde, now, DAY_MS)
}

/** Janela de 7 dias atual (limite "por semana", ZC-50), em blocos de 7 × 24 h desde a entrada no plano. */
export function weeklyWindow(desde: Date, now: Date): PlanWindow {
    return fixedWindow(desde, now, 7 * DAY_MS)
}

/** Vigência atual: o mês (mensal) ou o ano (anual) contado desde a entrada que contém `now`. */
export function billingWindow(desde: Date, billing: PlanBilling, now: Date): PlanWindow {
    return monthsWindow(desde, now, billing === "anual" ? 12 : 1)
}
