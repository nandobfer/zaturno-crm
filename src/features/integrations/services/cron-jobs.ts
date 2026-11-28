import { validateSchedule, type CronJobStateDto } from "@nandobfer/integracoes"
import { IntegrationUpdateError, persistence, toCronStateDto, updateIntegration } from "@nandobfer/integracoes/server"
import { getIntegrationConfig } from "@/lib/integrations/config"
import type { CronJobConfig } from "@/lib/integrations/catalog"

/**
 * Uma rotina dos Crons lida e editada fora da tela de Crons (ZC-50, aba do Agente Garimpeiro): a MESMA rotina, gravada
 * pelo mesmo caminho da central (`updateIntegration("crons")`: auditoria e recálculo do `nextRunAt`).
 */

export { IntegrationUpdateError }

export interface CronJobView {
    job: CronJobConfig
    state: CronJobStateDto | null
    schedulerEnabled: boolean
}

/** Uma rotina salva com o estado de execução (próxima e última). */
export async function getCronJob(jobId: string): Promise<CronJobView> {
    const config = await getIntegrationConfig("crons")
    const job = config.jobs.find((candidate) => candidate.id === jobId)
    if (!job) throw new IntegrationUpdateError("Rotina não encontrada")
    const states = await (await persistence()).cronStates.list()
    const state = states.find((candidate) => candidate.jobId === jobId)
    return { job, state: state ? toCronStateDto(state) : null, schedulerEnabled: config.schedulerEnabled }
}

/** Troca o agendamento e o interruptor de UMA rotina salva (a rotina precisa existir, interna do código). */
export async function updateCronJob(jobId: string, patch: Pick<CronJobConfig, "schedule" | "enabled">, actor: { authId: string }): Promise<CronJobView> {
    const config = await getIntegrationConfig("crons")
    if (!config.jobs.some((candidate) => candidate.id === jobId)) throw new IntegrationUpdateError("Rotina não encontrada")
    const invalid = validateSchedule(patch.schedule)
    if (invalid) throw new IntegrationUpdateError(invalid)
    const jobs = config.jobs.map((candidate) => (candidate.id === jobId ? { ...candidate, schedule: patch.schedule, enabled: patch.enabled } : candidate))
    await updateIntegration("crons", { publicValues: { jobs } }, actor.authId)
    return getCronJob(jobId)
}
