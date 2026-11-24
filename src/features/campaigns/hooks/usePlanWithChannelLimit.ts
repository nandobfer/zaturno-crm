"use client"

import { apiErrorMessage } from "@/lib/api"
import { useChannelLimit } from "./useChannelLimit"
import { toStartDate } from "../utils/start-date"
import { useSchedulePreview } from "./useSchedulePreview"

interface PlanSource {
    inicio: unknown
    janela: { de: string; ate: string }
    porMinuto: number
    total: number
    /** Número de envio da campanha (ZC-37): o limite é o dele. */
    numberId: string | null
}

/**
 * Plano de envio com o limite de 24 h do número de envio lido na Meta. Devolve o plano (ou `null`),
 * se há data e o estado do limite no formato de `SchedulePlanView`.
 */
export function usePlanWithChannelLimit({ inicio, janela, porMinuto, total, numberId }: PlanSource) {
    const channel = useChannelLimit(numberId)
    const start = toStartDate(inicio)
    const plan = useSchedulePreview({ inicio: start, janela, porMinuto, total, limiteDiario: channel.data ? channel.data.limite : undefined })
    const limit = {
        status: channel.isError || !numberId ? ("error" as const) : channel.data ? ("ready" as const) : ("loading" as const),
        message: !numberId
            ? "Escolha o número de envio na etapa WhatsApp para calcular o plano."
            : channel.isError
              ? apiErrorMessage(channel.error, "Não foi possível obter o limite de 24 h do número de envio na Meta.")
              : undefined,
        onRetry: () => void channel.refetch(),
    }
    return { plan, hasDate: start !== null, limit, channel }
}
