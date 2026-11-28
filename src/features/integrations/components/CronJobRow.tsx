"use client"

import type { ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { AlertCircle, CheckCircle2, Clock, Cog, Globe, Loader2, Play } from "lucide-react"
import { Button, IconButton } from "@/components/zaturno/button"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Switch } from "@/components/zaturno/switch"
import { TextField } from "@/components/zaturno/text-field"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/zaturno/utils"
import type { CronJobConfig } from "@/lib/integrations/catalog"
import { formatLogTimestamp } from "@/lib/integrations/log-format"
import { isOutsideWindowAt } from "@/lib/integrations/schedule"
import { useBrasiliaNow } from "@/features/agenda/hooks/useBrasiliaNow"
import type { CronJobStateDto } from "@nandobfer/integracoes"
import { ScheduleEditor } from "./ScheduleEditor"

/** Motivo para "Executar agora" estar indisponível, ou `null` quando pode executar. */
export function runNowBlockReason(job: CronJobConfig, savedJobs: CronJobConfig[], canRun: boolean, running: boolean): string | null {
    if (!canRun) return "Sem permissão para executar rotinas"
    if (running) return "A rotina já está em execução"
    const saved = savedJobs.find((candidate) => candidate.id === job.id)
    if (!saved || JSON.stringify(saved) !== JSON.stringify(job)) return "Salve as alterações antes de executar"
    return null
}

function RunNowButton({ label, blockReason, pending, onClick }: { label: string; blockReason: string | null; pending: boolean; onClick: () => void }) {
    const button = (
        <Button type="button" size="sm" onClick={onClick} disabled={blockReason !== null} isLoading={pending} aria-label={`Executar agora: ${label}`}>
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

function formatDate(iso?: string): string {
    return iso ? formatLogTimestamp(iso).slice(0, 16) : "—"
}

function LastRun({ state }: { state: CronJobStateDto }) {
    return (
        <span className={cn("flex items-center gap-1", state.lastStatus === "error" ? "text-danger" : "text-success")} title={state.lastError ?? undefined}>
            {state.lastStatus === "error" ? <AlertCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            Última: {formatDate(state.lastRunAt)}
            {state.lastDurationMs != null && ` · ${state.lastDurationMs} ms`}
        </span>
    )
}

const badgeMotion = {
    initial: { opacity: 0, scale: 0.9 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.9 },
    transition: { duration: 0.15 },
} as const

/** Selo com dica: o wrapper focável recebe a dica (o selo em si não aceita foco). */
function HintBadge({ label, hint, testId }: { label: string; hint: string; testId: string }) {
    return (
        <motion.span {...badgeMotion} className="inline-flex">
            <Tooltip content={hint}>
                <span tabIndex={0} className="inline-flex" data-testid={testId} aria-label={`${label}: ${hint}`}>
                    <Lozenge>{label}</Lozenge>
                </span>
            </Tooltip>
        </motion.span>
    )
}

/**
 * "Fora da janela" (ZC-64): rotina ligada, com janela, e o relógio de Brasília da tela fora dela. O relógio é `null`
 * no servidor e na hidratação, então o selo só aparece depois da montagem.
 */
function OutsideWindowBadge({ job }: { job: CronJobConfig }) {
    const now = useBrasiliaNow()
    const outside = job.enabled && now !== null && isOutsideWindowAt(job.schedule, now.minutes)
    const range = job.schedule.window
    return (
        <AnimatePresence initial={false}>
            {outside && range && (
                <HintBadge
                    key="outside"
                    label="Fora da janela"
                    testId="cron-outside-window"
                    hint={`Fora da janela (${range.start} às ${range.end}): a rotina volta a executar na próxima abertura.`}
                />
            )}
        </AnimatePresence>
    )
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

export interface CronJobRowProps {
    job: CronJobConfig
    /** Índice na lista (ids dos campos do formulário). */
    index?: number
    onChange: (patch: Partial<CronJobConfig>) => void
    state?: CronJobStateDto
    disabled?: boolean
    runBlockReason: string | null
    running: boolean
    onRun: () => void
    /** Só nas rotinas HTTP da tela de Crons. */
    onRemove?: () => void
    /** Rótulo editável (rotinas HTTP da tela de Crons). */
    onLabelChange?: (label: string) => void
    className?: string
    footer?: ReactNode
}

/**
 * Uma rotina do agendador: interruptor, "Executar agora", agendamento (`ScheduleEditor`) e o estado (próxima e última
 * execução). O MESMO componente na tela de Crons e na aba do Agente Garimpeiro (ZC-50), que edita a mesma rotina.
 */
export function CronJobRow({ job, index = 0, onChange, state, disabled, runBlockReason, running, onRun, onRemove, onLabelChange, className, footer }: CronJobRowProps) {
    return (
        <div className={cn("space-y-4 rounded-lg border border-default p-4 transition-opacity", !job.enabled && "opacity-70", className)}>
            {/* No celular, o nome ocupa a primeira linha inteira e as ações descem para a segunda (ZC-57). */}
            <div className="flex items-start justify-between gap-3 max-sm:flex-wrap">
                <div className="flex min-w-0 flex-1 items-center gap-2 max-sm:basis-full" data-testid="cron-job-name">
                    {job.kind === "http" ? <Globe className="h-4 w-4 shrink-0 text-icon-information" aria-hidden /> : <Cog className="h-4 w-4 shrink-0 text-icon-discovery" aria-hidden />}
                    {job.kind === "http" && onLabelChange ? (
                        <TextField
                            label="Nome da rotina"
                            isLabelHidden
                            size="sm"
                            className="flex-1"
                            inputClassName="font-medium"
                            value={job.label}
                            onChange={(event) => onLabelChange(event.target.value)}
                            disabled={disabled}
                        />
                    ) : (
                        <span className="break-words font-medium sm:truncate">{job.label}</span>
                    )}
                    {job.kind === "internal" && (
                        <HintBadge label="Rotina interna" testId="cron-internal" hint="Rotina do sistema: só pode ser ligada, desligada e agendada." />
                    )}
                    <OutsideWindowBadge job={job} />
                </div>
                <div className="flex shrink-0 items-center gap-2 max-sm:w-full max-sm:justify-end" data-testid="cron-job-actions">
                    <RunNowButton label={job.label} pending={running} blockReason={runBlockReason} onClick={onRun} />
                    <Switch label={`Ativar ${job.label}`} isLabelHidden checked={job.enabled} onCheckedChange={(enabled) => onChange({ enabled })} disabled={disabled} />
                    {job.kind === "http" && onRemove && <IconButton icon="trash-2" label={`Remover ${job.label}`} appearance="danger-subtle" size="sm" onClick={onRemove} disabled={disabled} />}
                </div>
            </div>

            {job.kind === "http" && (
                <TextField
                    id={`cron-path-${index}`}
                    label="Caminho"
                    value={job.path ?? ""}
                    onChange={(event) => onChange({ path: event.target.value })}
                    placeholder="/api/routines/..."
                    inputClassName="font-mono text-xs"
                    disabled={disabled}
                />
            )}

            <ScheduleEditor value={job.schedule} onChange={(schedule) => onChange({ schedule })} disabled={disabled} />
            <JobStatus state={state} enabled={job.enabled} manualRunning={running} />
            {footer}
        </div>
    )
}
