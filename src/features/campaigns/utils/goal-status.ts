import type { ICampaignSendPlan } from "@/lib/db/models/Campaign"
import type { CampaignStatus, GoalStatus } from "../constants"

/**
 * Status e ritmo esperado das metas (issue #69). Ritmo esperado = onde a meta deveria estar hoje
 * para ser atingida no fim da campanha:
 * - financeira e conversão: meta × (dias passados ÷ dias do período), contando o 1º dia e hoje;
 * - acionamento: meta × (envios que o plano de envio previa até agora ÷ total do plano); o dia de
 *   hoje conta pela fração já passada da sua janela.
 * O ritmo só existe com a campanha em andamento. Status (texto e cor, nesta precedência):
 * aguardando (personalizada sem realizado) → atingida (realizado ≥ meta, a qualquer momento) →
 * não atingida (período encerrado) → não iniciada → no ritmo / abaixo do ritmo. Personalizadas
 * usam só aguardando, atingida e não atingida.
 */

export type GoalPhase = "nao_iniciada" | "em_andamento" | "encerrada"
export type GoalMetric = "financeira" | "conversao" | "acionamento"

export interface GoalTiming {
    /** `null` = sem período (campanha antiga) e ainda não encerrada: sem ritmo nem status de ritmo. */
    phase: GoalPhase | null
    /** Fração do período já passada (0–1), `null` sem período. */
    elapsed: number | null
    /** Fração do plano de envio prevista até agora (0–1), `null` sem plano. */
    planned: number | null
}

const DAY_MS = 86_400_000
const OFFSET_MS = -3 * 3_600_000
const dayNumber = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / DAY_MS
const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number)
    return (h ?? 0) * 60 + (m ?? 0)
}
const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/** Dia (`yyyy-MM-dd`) e minuto do dia em Brasília (UTC−3 fixo, como o plano de envio). */
export function brasiliaClock(now: Date): { day: string; minutes: number } {
    const local = new Date(now.getTime() + OFFSET_MS)
    return { day: local.toISOString().slice(0, 10), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() }
}

type Period = { inicio: string | null; fim: string | null } | null | undefined

/** Fase da campanha para as metas: abortada ou envios concluídos com a data fim passada = encerrada. */
export function campaignPhase(status: CampaignStatus, periodo: Period, today: string): GoalPhase | null {
    const fim = periodo?.fim ?? null
    if (status === "abortada") return "encerrada"
    if (status === "concluida" && (!fim || fim < today)) return "encerrada"
    if (!periodo?.inicio || !fim) return null
    if (today < periodo.inicio) return "nao_iniciada"
    if (today > fim) return "encerrada"
    return "em_andamento"
}

/** Fração do período passada: dia 10 de 30 = 10/30 (conta o 1º dia e hoje). */
export function elapsedFraction(periodo: Period, today: string): number | null {
    if (!periodo?.inicio || !periodo.fim) return null
    const total = dayNumber(periodo.fim) - dayNumber(periodo.inicio) + 1
    if (total <= 0) return null
    return clamp01((dayNumber(today) - dayNumber(periodo.inicio) + 1) / total)
}

/** Fração dos envios que o plano previa até agora (dias anteriores inteiros + parte de hoje). */
export function plannedFraction(plano: ICampaignSendPlan | null | undefined, now: Date): number | null {
    if (!plano || plano.total <= 0) return null
    const { day, minutes } = brasiliaClock(now)
    let sent = 0
    for (const item of plano.dias) {
        if (item.data < day) sent += item.envios
        else if (item.data === day) {
            const start = toMinutes(item.inicio)
            const end = toMinutes(item.fim)
            sent += end > start ? item.envios * clamp01((minutes - start) / (end - start)) : minutes >= start ? item.envios : 0
        }
    }
    return clamp01(sent / plano.total)
}

export function goalTiming(campaign: { status: CampaignStatus; periodo?: Period; plano?: ICampaignSendPlan | null }, now: Date): GoalTiming {
    const { day } = brasiliaClock(now)
    return { phase: campaignPhase(campaign.status, campaign.periodo, day), elapsed: elapsedFraction(campaign.periodo, day), planned: plannedFraction(campaign.plano, now) }
}

const round2 = (value: number) => Math.round(value * 100) / 100

/** Onde a meta deveria estar hoje; `null` fora do andamento, em personalizadas ou sem base (período/plano). */
export function expectedPace(metrica: GoalMetric | null, valor: number, timing: GoalTiming): number | null {
    if (timing.phase !== "em_andamento" || !metrica) return null
    const fraction = metrica === "acionamento" ? timing.planned : timing.elapsed
    return fraction === null ? null : round2(valor * fraction)
}

export function goalStatus(goal: { manual: boolean; valor: number; realizado: number | null; ritmoEsperado: number | null }, phase: GoalPhase | null): GoalStatus | null {
    if (goal.realizado === null) return goal.manual ? "aguardando" : phase === "nao_iniciada" ? "nao_iniciada" : null
    if (goal.realizado >= goal.valor) return "atingida"
    if (phase === "encerrada") return "nao_atingida"
    if (goal.manual) return null
    if (phase === "nao_iniciada") return "nao_iniciada"
    if (phase === "em_andamento" && goal.ritmoEsperado !== null) return goal.realizado >= goal.ritmoEsperado ? "no_ritmo" : "abaixo_ritmo"
    return null
}
