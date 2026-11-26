"use client"

import { useState } from "react"
import { toast } from "sonner"
import { CalendarClock, Undo2 } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import type { CronJobConfig } from "@/lib/integrations/catalog"
import { CronJobRow, runNowBlockReason } from "@/features/integrations/components/CronJobRow"
import { useRunCronJob } from "@/features/integrations/hooks/useIntegrations"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useGarimpeiroSchedule, useSaveGarimpeiroSchedule } from "@/features/garimpeiro/hooks/useGarimpeiroSchedule"

/**
 * Rotina do Agente Garimpeiro (ZC-50) na aba global: o MESMO componente de rotina da tela de Crons (`CronJobRow`), preso
 * à rotina `garimpeiro-prospectar`. Agendamento, interruptor e "Executar agora" valem nas duas telas.
 */
export function GarimpeiroScheduleCard({ readOnly }: { readOnly: boolean }) {
    const query = useGarimpeiroSchedule()
    const save = useSaveGarimpeiroSchedule()
    const run = useRunCronJob()
    const { can } = usePermissions()
    const [draft, setDraft] = useState<CronJobConfig | null>(null)

    if (query.isLoading) return <Skeleton shape="rect" height="10rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar a rotina" onRetry={() => void query.refetch()} />
    const saved = query.data.job
    const job = draft ?? saved
    const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved)

    return (
        <Card icon={<CalendarClock />} title="Rotina" description="A cada disparo, todas as empresas com o Agente Garimpeiro ligado entram na fila. É a mesma rotina da tela de Crons.">
            <div className="space-y-3">
                <CronJobRow
                    job={job}
                    onChange={(patch) => setDraft({ ...job, ...patch })}
                    state={query.data.state ?? undefined}
                    disabled={readOnly}
                    runBlockReason={runNowBlockReason(job, [saved], can("integrations.crons.run"), Boolean(query.data.state?.running) || run.isPending)}
                    running={run.isPending}
                    onRun={() =>
                        run.mutate(saved.id, {
                            onSuccess: (result) => (result.ok ? toast.success(result.message) : toast.error(result.message)),
                            onSettled: () => void query.refetch(),
                        })
                    }
                />
                {!query.data.schedulerEnabled && <p className="text-xs text-warning">O agendador interno está desligado na integração Crons: a rotina não dispara sozinha.</p>}
                {!readOnly && (
                    <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" disabled={!dirty || save.isPending} onClick={() => setDraft(null)}>
                            <Undo2 className="size-4" aria-hidden /> Desfazer
                        </Button>
                        <Button type="button" size="sm" appearance="primary" iconBefore="save" disabled={!dirty} isLoading={save.isPending} onClick={() => save.mutate({ schedule: job.schedule, enabled: job.enabled }, { onSuccess: () => setDraft(null) })}>
                            Salvar rotina
                        </Button>
                    </div>
                )}
            </div>
        </Card>
    )
}
