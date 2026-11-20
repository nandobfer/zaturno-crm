/**
 * Plano de envio dia a dia (FR-056): janela diária (padrão 08:30–17:30) RECORTADA ao horário
 * comercial (08:00–18:00), sem fins de semana, velocidade 2–20 msg/min; cada dia é limitado pela
 * capacidade da janela ou pelo limite de 24 h do número de envio na Meta (`readMessagingLimit`,
 * sem valor de reserva; `null` = sem limite) — o plano indica qual prevalece.
 * Horários em Brasília (UTC−3 fixo, como `business-time.ts`).
 */

const OFFSET_MS = -3 * 3_600_000
const BUSINESS_START = 8 * 60
const BUSINESS_END = 18 * 60
const DAY_MS = 86_400_000

export type PlanLimit = "janela" | "limite_diario"

export interface PlanDay {
    data: string
    envios: number
    inicio: string
    fim: string
    limitante: PlanLimit
}

export interface SchedulePlan {
    janelaEfetiva: { de: string; ate: string }
    capacidadeDiaria: number
    /** Limite de 24 h do número; `null` = sem limite. */
    limiteDiario: number | null
    limitante: PlanLimit
    dias: PlanDay[]
    terminoPrevisto: string | null
}

export interface SchedulePlanInput {
    inicio: Date
    janela: { de: string; ate: string }
    porMinuto: number
    total: number
    /** Limite de 24 h do número de envio na Meta; `null` = sem limite. Obrigatório. */
    limiteDiario: number | null
}

const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number)
    return (h ?? 0) * 60 + (m ?? 0)
}
const toHHMM = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(Math.round(minutes % 60)).padStart(2, "0")}`

/** Janela recortada ao horário comercial; `null` se não sobra intervalo. */
export function effectiveWindow(janela: { de: string; ate: string }): { de: number; ate: number } | null {
    const de = Math.max(BUSINESS_START, toMinutes(janela.de))
    const ate = Math.min(BUSINESS_END, toMinutes(janela.ate))
    return ate > de ? { de, ate } : null
}

export function buildSchedulePlan({ inicio, janela, porMinuto, total, limiteDiario }: SchedulePlanInput): SchedulePlan {
    const cap = limiteDiario ?? Number.POSITIVE_INFINITY
    const window = effectiveWindow(janela) ?? { de: BUSINESS_START, ate: BUSINESS_START }
    const rate = Math.min(20, Math.max(2, Math.round(porMinuto)))
    const capacity = (window.ate - window.de) * rate
    const plan: SchedulePlan = {
        janelaEfetiva: { de: toHHMM(window.de), ate: toHHMM(window.ate) },
        capacidadeDiaria: capacity,
        limiteDiario,
        limitante: capacity <= cap ? "janela" : "limite_diario",
        dias: [],
        terminoPrevisto: null,
    }
    if (total <= 0 || capacity <= 0) return plan

    const local = new Date(inicio.getTime() + OFFSET_MS)
    let day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
    let startMinute = Math.max(window.de, local.getUTCHours() * 60 + local.getUTCMinutes())
    let remaining = total
    for (let guard = 0; remaining > 0 && guard < 3660; guard += 1) {
        const weekday = new Date(day).getUTCDay()
        if (weekday !== 0 && weekday !== 6 && startMinute < window.ate) {
            const dayCapacity = Math.floor((window.ate - startMinute) * rate)
            const daily = Math.min(dayCapacity, cap)
            const envios = Math.min(daily, remaining)
            if (envios > 0) {
                const end = startMinute + envios / rate
                plan.dias.push({
                    data: new Date(day).toISOString().slice(0, 10),
                    envios,
                    inicio: toHHMM(startMinute),
                    fim: toHHMM(Math.ceil(end)),
                    limitante: dayCapacity <= cap ? "janela" : "limite_diario",
                })
                remaining -= envios
                if (remaining === 0) plan.terminoPrevisto = new Date(day + Math.ceil(end) * 60_000 - OFFSET_MS).toISOString()
            }
        }
        day += DAY_MS
        startMinute = window.de
    }
    return plan
}
