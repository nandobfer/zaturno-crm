"use client"

import { useMemo } from "react"
import { buildSchedulePlan, type SchedulePlan } from "../utils/schedule-plan"
import { toStartDate } from "../utils/start-date"

export { toStartDate }

export interface SchedulePreviewInput {
    inicio: Date | null
    janela: { de: string; ate: string }
    porMinuto: number
    total: number
    /** Limite de 24 h do número de envio (`useChannelLimit`); `undefined` = ainda não obtido (sem plano). */
    limiteDiario: number | null | undefined
}

/** Data de início → `yyyy-MM-dd` no fuso de Brasília (valor do seletor de data). */
export function toDateParam(value: unknown): string {
    const date = toStartDate(value)
    return date ? new Date(date.getTime() - 3 * 3_600_000).toISOString().slice(0, 10) : ""
}

/** `yyyy-MM-dd` escolhido no seletor → início do dia em Brasília (o plano começa na janela). */
export function fromDateParam(value: string): Date | null {
    return value ? new Date(`${value}T00:00:00-03:00`) : null
}

/**
 * Plano de envio dia a dia (FR-056) calculado no cliente com o MESMO motor puro do servidor
 * (`buildSchedulePlan`), o que vale também para campanhas ainda não salvas. Sem data ou sem o
 * limite do número → `null`.
 */
export function useSchedulePreview({ inicio, janela, porMinuto, total, limiteDiario }: SchedulePreviewInput): SchedulePlan | null {
    const time = inicio?.getTime() ?? null
    const { de, ate } = janela
    return useMemo(() => {
        if (time === null || !Number.isFinite(porMinuto) || limiteDiario === undefined) return null
        return buildSchedulePlan({ inicio: new Date(time), janela: { de, ate }, porMinuto, total, limiteDiario })
    }, [time, de, ate, porMinuto, total, limiteDiario])
}
