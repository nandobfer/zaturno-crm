"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { AlertCircle, CheckCircle2, Clock, Cog, Globe, Loader2, Play } from "lucide-react"
import { toast } from "sonner"
import { Button, IconButton } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Switch } from "@/components/zaturno/switch"
import { TextField } from "@/components/zaturno/text-field"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/zaturno/utils"
import type { CronJobConfig } from "@/lib/integrations/catalog"
import { formatLogTimestamp } from "@/lib/integrations/log-format"
import { integrationErrorMessage, useRunCronJob } from "../hooks/useIntegrations"
import type { CronJobStateDto } from "../types"
import { ScheduleEditor } from "./ScheduleEditor"

interface CronJobsEditorProps {
    value: CronJobConfig[]
    onChange: (value: CronJobConfig[]) => void
    states?: CronJobStateDto[]
    disabled?: boolean
    /** Rotinas como estão salvas: "Executar agora" roda a versão salva, então exige rotina sem alterações. */
    savedJobs?: CronJobConfig[]
    /** `integrations.crons.run`. */
    canRun?: boolean
}

/** Motivo para "Executar agora" estar indisponível, ou `null` quando pode executar. */
export function runNowBlockReason(
    job: CronJobConfig,
    savedJobs: CronJobConfig[],
    canRun: boolean,
    running: boolean,
): string | null {
    if (!canRun) return "Sem permissão para executar rotinas"
    if (running) return "A rotina já está em execução"
    const saved = savedJobs.find((candidate) => candidate.id === job.id)
    if (!saved || JSON.stringify(saved) !== JSON.stringify(job)) return "Salve as alterações antes de executar"
    return null
}

function RunNowButton({ label, blockReason, pending, onClick }: { label: string; blockReason: string | null; pending: boolean; onClick: () => void }) {
    const button = (
        <Button
            type="button"
            size="sm"
            onClick={onClick}
            disabled={blockReason !== null}
            isLoading={pending}
            aria-label={`Executar agora: ${label}`}
        >
            <Play className="size-3.5" aria-hidden />
            Executar agora
        </Button>
    )
    if (!blockReason || pending) return button
    // Botão desabilitado não dispara eventos de ponteiro: o tooltip fica no wrapper.
    return (
        <Tooltip content={blockReason}>
            <span tabIndex={0} className="inline-flex" data-testid="run-now-blocked">
                {button}
            </span>
        </Tooltip>
    )
}

function slugify(text: string): string {
    return text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60)
}

function formatDate(iso?: string): string {
    return iso ? formatLogTimestamp(iso).slice(0, 16) : "—"
}

function JobStatus({ state, enabled, manualRunning }: { state?: CronJobStateDto; enabled: boolean; manualRunning?: boolean }) {
    if (state?.running || manualRunning) {
        return (
            <span className="flex items-center gap-1 text-xs text-information">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Executando
            </span>
        )
    }
    if (!enabled) {
        return (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle">
                Desativada
                {state?.lastRunAt && <LastRun state={state} />}
            </span>
        )
    }
    return (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle">
            <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" /> Próxima: {formatDate(state?.nextRunAt)}
            </span>
            {state?.lastRunAt && <LastRun state={state} />}
        </span>
    )
}

function LastRun({ state }: { state: CronJobStateDto }) {
    return (
        <span
            className={cn("flex items-center gap-1", state.lastStatus === "error" ? "text-danger" : "text-success")}
            title={state.lastError ?? undefined}
        >
            {state.lastStatus === "error" ? <AlertCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            Última: {formatDate(state.lastRunAt)}
            {state.lastDurationMs != null && ` · ${state.lastDurationMs} ms`}
        </span>
    )
}

/**
 * Lista das rotinas do agendador. Rotinas HTTP chamam uma rota da própria aplicação; rotinas
 * internas (ex.: verificação de status) só têm agendamento e podem ser desativadas.
 */
export function CronJobsEditor({ value, onChange, states = [], disabled, savedJobs = [], canRun = false }: CronJobsEditorProps) {
    const stateById = new Map(states.map((state) => [state.jobId, state]))
    const runJob = useRunCronJob()
    const [confirmJob, setConfirmJob] = useState<CronJobConfig | null>(null)
    const [runningJobId, setRunningJobId] = useState<string | null>(null)

    const executeNow = async (job: CronJobConfig) => {
        setConfirmJob(null)
        setRunningJobId(job.id)
        try {
            const result = await runJob.mutateAsync(job.id)
            if (result.ok) toast.success(`"${job.label}" executada (${result.message}, ${result.durationMs} ms)`)
            else toast.error(`"${job.label}" falhou: ${result.message}`)
        } catch (error) {
            toast.error(integrationErrorMessage(error, `Não foi possível executar "${job.label}"`))
        } finally {
            setRunningJobId(null)
        }
    }
    const update = (index: number, patch: Partial<CronJobConfig>) =>
        onChange(value.map((job, i) => (i === index ? { ...job, ...patch } : job)))

    const addJob = () => {
        let id = "nova-rotina"
        for (let n = 2; value.some((job) => job.id === id); n++) id = `nova-rotina-${n}`
        onChange([
            ...value,
            { id, label: "Nova rotina", kind: "http", path: "/api/routines/run", schedule: { type: "daily", time: "00:00" }, enabled: false },
        ])
    }

    return (
        <div className="space-y-3">
            <AnimatePresence initial={false}>
                {value.map((job, index) => (
                    <motion.div
                        key={index}
                        layout
                        initial={{ opacity: 0, y: -8, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, height: 0, marginTop: 0, scale: 0.98 }}
                        transition={{ duration: 0.22 }}
                        className={cn("space-y-4 rounded-lg border border-default p-4 transition-opacity", !job.enabled && "opacity-70")}
                    >
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                                {job.kind === "http" ? (
                                    <Globe className="h-4 w-4 shrink-0 text-icon-information" aria-hidden />
                                ) : (
                                    <Cog className="h-4 w-4 shrink-0 text-icon-discovery" aria-hidden />
                                )}
                                {job.kind === "http" ? (
                                    <TextField
                                        label="Nome da rotina"
                                        isLabelHidden
                                        size="sm"
                                        className="flex-1"
                                        inputClassName="font-medium"
                                        value={job.label}
                                        onChange={(event) => {
                                            const label = event.target.value
                                            const isNew = !stateById.has(job.id) && job.id.startsWith("nova-rotina")
                                            update(index, isNew ? { label, id: slugify(label) || job.id } : { label })
                                        }}
                                        disabled={disabled}
                                    />
                                ) : (
                                    <span className="truncate font-medium">{job.label}</span>
                                )}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <RunNowButton
                                    label={job.label}
                                    pending={runningJobId === job.id}
                                    blockReason={runNowBlockReason(job, savedJobs, canRun, Boolean(stateById.get(job.id)?.running))}
                                    onClick={() => setConfirmJob(job)}
                                />
                                <Switch
                                    label={`Ativar ${job.label}`}
                                    isLabelHidden
                                    checked={job.enabled}
                                    onCheckedChange={(enabled) => update(index, { enabled })}
                                    disabled={disabled}
                                />
                                {job.kind === "http" && (
                                    <IconButton
                                        icon="trash-2"
                                        label={`Remover ${job.label}`}
                                        appearance="danger-subtle"
                                        size="sm"
                                        onClick={() => onChange(value.filter((_, i) => i !== index))}
                                        disabled={disabled}
                                    />
                                )}
                            </div>
                        </div>

                        {job.kind === "http" && (
                            <TextField
                                id={`cron-path-${index}`}
                                label="Caminho"
                                value={job.path ?? ""}
                                onChange={(event) => update(index, { path: event.target.value })}
                                placeholder="/api/routines/..."
                                inputClassName="font-mono text-xs"
                                disabled={disabled}
                            />
                        )}

                        <ScheduleEditor value={job.schedule} onChange={(schedule) => update(index, { schedule })} disabled={disabled} />
                        <JobStatus state={stateById.get(job.id)} enabled={job.enabled} manualRunning={runningJobId === job.id} />
                    </motion.div>
                ))}
            </AnimatePresence>
            <Button type="button" size="sm" iconBefore="plus" onClick={addJob} disabled={disabled}>
                Adicionar rotina
            </Button>

            <ConfirmDialog
                open={confirmJob !== null}
                onOpenChange={(open) => !open && setConfirmJob(null)}
                appearance="primary"
                title={`Executar “${confirmJob?.label}” agora?`}
                description="A rotina salva será executada imediatamente, com os mesmos efeitos da execução agendada. A próxima execução agendada não muda."
                confirmLabel="Executar agora"
                onConfirm={() => {
                    if (confirmJob) void executeNow(confirmJob)
                }}
            />
        </div>
    )
}
