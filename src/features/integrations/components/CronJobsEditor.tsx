"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import type { CronJobConfig } from "@/lib/integrations/catalog"
import { integrationErrorMessage, useRunCronJob } from "../hooks/useIntegrations"
import type { CronJobStateDto } from "../types"
import { CronJobRow, runNowBlockReason } from "./CronJobRow"

export { runNowBlockReason }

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

function slugify(text: string): string {
    return text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60)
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
                    >
                        <CronJobRow
                            job={job}
                            index={index}
                            onChange={(patch) => update(index, patch)}
                            state={stateById.get(job.id)}
                            disabled={disabled}
                            running={runningJobId === job.id}
                            runBlockReason={runNowBlockReason(job, savedJobs, canRun, Boolean(stateById.get(job.id)?.running))}
                            onRun={() => setConfirmJob(job)}
                            onRemove={() => onChange(value.filter((_, i) => i !== index))}
                            onLabelChange={(label) => {
                                const isNew = !stateById.has(job.id) && job.id.startsWith("nova-rotina")
                                update(index, isNew ? { label, id: slugify(label) || job.id } : { label })
                            }}
                        />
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
