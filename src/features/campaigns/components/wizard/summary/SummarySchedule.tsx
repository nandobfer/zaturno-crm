"use client"

import { AlertTriangle, CalendarClock, CalendarDays, Gauge } from "lucide-react"
import type { CampaignInput } from "../../../schemas"
import type { usePlanWithChannelLimit } from "../../../hooks/usePlanWithChannelLimit"
import { toDateParam } from "../../../hooks/useSchedulePreview"
import { dispatchEndsAfterPeriod } from "../../../utils/campaign-situation"
import { formatPeriod } from "../../../utils/period-format"
import { scheduleWindowSummary } from "../schedule/ScheduleWindowField"
import { SchedulePlanView } from "../SchedulePlanView"
import { MissingNotice } from "./SummaryParts"

/** Período da campanha ("dd/mm/aaaa a dd/mm/aaaa"), separado da agenda de envio. */
export function SummaryPeriod({ periodo }: { periodo: CampaignInput["periodo"] }) {
    const label = formatPeriod(periodo)
    return (
        <div className="space-y-2">
            <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2.5 text-sm">
                <CalendarDays className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                {label ? <span className="tabular-nums" data-testid="summary-period">{label}</span> : <MissingNotice>Defina o período da campanha.</MissingNotice>}
            </div>
        </div>
    )
}

/** Agenda de envio: início e janela (resumo do campo da etapa 4), velocidade e o plano compacto. */
export function SummarySchedule({ agenda, schedule, total, periodoFim }: { agenda: CampaignInput["agenda"]; schedule: ReturnType<typeof usePlanWithChannelLimit>; total: number; periodoFim?: string | null }) {
    const summary = scheduleWindowSummary({ data: toDateParam(agenda.inicio), de: agenda.janela.de, ate: agenda.janela.ate })
    const porMinuto = Number(agenda.porMinuto)
    const seconds = 60 / Math.max(1, porMinuto)
    return (
        <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
                <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2.5 text-sm">
                    <CalendarClock className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                    {summary ? <span className="tabular-nums" data-testid="summary-window">{summary}</span> : <MissingNotice>Defina a data de início.</MissingNotice>}
                </div>
                <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2.5 text-sm">
                    <Gauge className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                    <span className="tabular-nums">
                        <span className="font-semibold">{porMinuto}/min</span>
                        <span className="text-muted-foreground"> · 1 mensagem a cada {seconds.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s</span>
                    </span>
                </div>
            </div>
            {dispatchEndsAfterPeriod(periodoFim, schedule.plan?.terminoPrevisto) && (
                <p className="flex items-center gap-1.5 text-sm text-warning">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> A previsão de término dos envios passa da data fim da campanha.
                </p>
            )}
            {(schedule.hasDate || schedule.limit.status === "error") && (
                <SchedulePlanView plan={schedule.plan} hasDate={schedule.hasDate} limit={schedule.limit} total={total} porMinuto={porMinuto} compact />
            )}
        </div>
    )
}
