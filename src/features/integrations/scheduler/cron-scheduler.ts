import { hostname } from "os"
import { dbConnect } from "@/lib/db"
import { CronJobState } from "@/lib/db/models/CronJobState"
import {
    CONVERSATION_RESERVATION_JOB_ID,
    CLASSIFICADOR_JOB_ID,
    HEALTH_CHECK_JOB_ID,
    MORNING_SUMMARY_JOB_ID,
    PORTFOLIO_COVERAGE_JOB_ID,
    PORTFOLIO_IMPORTANCE_JOB_ID,
    PORTFOLIO_RETURN_JOB_ID,
    PRICE_VIGENCIA_JOB_ID,
    SALES_AGENT_KNOWLEDGE_JOB_ID,
    SALES_AGENT_KNOWLEDGE_CLEANUP_JOB_ID,
    ENGRAMIND_PENDING_WRITES_JOB_ID,
    PAYMENTS_JOB_ID,
    VISITS_JOB_ID,
    ALERTS_JOB_ID,
    WHATSAPP_WEB_HISTORY_JOB_ID,
    GARIMPEIRO_JOB_ID,
    FX_PTAX_JOB_ID,
    AI_SUBSCRIPTION_DAYS_JOB_ID,
    type CronJobConfig,
} from "@/lib/integrations/catalog"
import { getIntegrationConfig, getInternalBaseUrl } from "@/lib/integrations/config"
import { integrationDebug } from "@/lib/integrations/debug"
import { isOutsideWindow, nextRunAt, scheduleSignature, validateSchedule } from "@/lib/integrations/schedule"
import { logger } from "@/lib/logger"

/**
 * Agendador interno dos crons.
 *
 * Um tick por minuto em CADA instância (Docker) ou pelo Vercel Cron. Para cada rotina ativa, a instância tenta
 * reivindicar atomicamente o lease no Mongo (`nextRunAt <= agora` e sem lease vigente);
 * somente quem vence executa. O `nextRunAt` já é avançado na reivindicação, então uma
 * execução lenta ou que falha não dispara de novo no minuto seguinte.
 */

export const SCHEDULER_TICK_MS = 60_000
/** Lease máximo de uma execução. Passado o prazo, outra instância pode assumir. */
export const JOB_LEASE_MS = 15 * 60_000
const HTTP_JOB_TIMEOUT_MS = 10 * 60_000

const INSTANCE = `${hostname()}#${process.env.NODE_APP_INSTANCE ?? process.pid}`
const dbg = integrationDebug("crons")

export type InternalJobRunner = () => Promise<string | void>

const internalRunners = new Map<string, InternalJobRunner>()

export function registerInternalJob(id: string, runner: InternalJobRunner): void {
    internalRunners.set(id, runner)
}

async function runHttpJob(job: CronJobConfig, cronSecret: string | undefined): Promise<string> {
    if (!job.path) throw new Error("Rotina HTTP sem caminho configurado")
    if (!cronSecret) throw new Error("Cron secret não configurado")
    const url = `${await getInternalBaseUrl()}${job.path}`
    dbg.request(`${job.label}: POST ${url}`)
    const res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${cronSecret}` },
        cache: "no-store",
        signal: AbortSignal.timeout(HTTP_JOB_TIMEOUT_MS),
    })
    const text = await res.text().catch(() => "")
    dbg.response(`${job.label}: HTTP ${res.status}`, { body: text.slice(0, 1000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`)
    return `HTTP ${res.status}`
}

async function executeJob(job: CronJobConfig, cronSecret: string | undefined): Promise<string> {
    if (job.kind === "internal") {
        const runner = internalRunners.get(job.id)
        if (!runner) throw new Error(`Rotina interna "${job.id}" não registrada`)
        return (await runner()) ?? "OK"
    }
    return runHttpJob(job, cronSecret)
}

/**
 * Instante de referência do tick para (re)calcular `nextRunAt`: 1 ms antes do minuto atual.
 * O tick roda em hh:mm:01, então calcular "a partir de agora" pularia a rotina agendada para
 * o próprio minuto (edição para 08:51 processada às 08:51:01 cairia em amanhã). Não há
 * execução dupla: quem reivindica já avança `nextRunAt` a partir do instante real.
 */
export function tickReference(now: Date): Date {
    return new Date(Math.floor(now.getTime() / SCHEDULER_TICK_MS) * SCHEDULER_TICK_MS - 1)
}

/**
 * Garante UM documento de estado por rotina e recalcula `nextRunAt` quando o agendamento foi
 * editado (em outra instância, ou antes de o salvamento recalcular).
 *
 * São duas operações de propósito: o upsert só cria (`$setOnInsert`) e o recálculo nunca faz
 * upsert. Um único upsert filtrando por `scheduleSignature: { $ne }` insere um documento novo
 * a cada tick quando o agendamento NÃO mudou. Corrida entre instâncias no upsert gera E11000
 * (índice único de `jobId`) — inofensivo, outra já criou.
 */
export async function syncJobState(job: CronJobConfig, now: Date): Promise<void> {
    const signature = scheduleSignature(job.schedule)
    const reference = tickReference(now)
    try {
        await CronJobState.updateOne(
            { jobId: job.id },
            // `jobId` entra no documento criado pela igualdade do filtro.
            { $setOnInsert: { scheduleSignature: signature, nextRunAt: nextRunAt(job.schedule, reference) } },
            { upsert: true },
        )
    } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error
    }
    const changed = await CronJobState.updateOne(
        { jobId: job.id, scheduleSignature: { $ne: signature } },
        { $set: { scheduleSignature: signature, nextRunAt: nextRunAt(job.schedule, reference) } },
    )
    if (changed.modifiedCount > 0) {
        dbg.step(`Agendamento de "${job.label}" alterado: próxima em ${nextRunAt(job.schedule, reference).toISOString()}`)
    }
}

/**
 * Recalcula já o `nextRunAt` das rotinas indicadas, a partir de `now` (instante do
 * salvamento). Chamado por `updateIntegration("crons")` para que a próxima execução reflita
 * a edição na hora — sem esperar o tick — e para que uma rotina religada não dispare de
 * imediato por um `nextRunAt` antigo. Uma execução em andamento não é afetada: o lease e o
 * `finishJob` não dependem de `nextRunAt`.
 */
export async function rescheduleJobs(jobs: CronJobConfig[], now: Date = new Date()): Promise<void> {
    for (const job of jobs) {
        if (validateSchedule(job.schedule)) continue
        const next = nextRunAt(job.schedule, now)
        try {
            await CronJobState.updateOne(
                { jobId: job.id },
                { $set: { scheduleSignature: scheduleSignature(job.schedule), nextRunAt: next } },
                { upsert: true },
            )
        } catch (error) {
            if ((error as { code?: number }).code !== 11000) throw error
        }
        dbg.step(`Agendamento de "${job.label}" recalculado: próxima em ${next.toISOString()}`)
    }
}

/**
 * Execução vencida fora da janela de horário (ZC-64: processo fora do ar, agendador religado ou tick atrasado): não
 * executa, só adia `nextRunAt` para a próxima ocorrência dentro da janela. Mesmo filtro atômico do lease, e sem gravar
 * `lastRunAt` nem status — adiar não é execução nem falha.
 */
async function deferOutsideWindow(job: CronJobConfig, now: Date): Promise<void> {
    const next = nextRunAt(job.schedule, now)
    const deferred = await CronJobState.updateOne(
        { jobId: job.id, nextRunAt: { $lte: now }, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
        { $set: { nextRunAt: next } },
    )
    if (deferred.modifiedCount > 0) dbg.step(`"${job.label}" fora da janela: próxima em ${next.toISOString()}`)
}

async function claimJob(job: CronJobConfig, now: Date): Promise<boolean> {
    const claimed = await CronJobState.findOneAndUpdate(
        {
            jobId: job.id,
            nextRunAt: { $lte: now },
            $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
        },
        {
            $set: {
                lockedUntil: new Date(now.getTime() + JOB_LEASE_MS),
                lockedBy: INSTANCE,
                lastRunAt: now,
                nextRunAt: nextRunAt(job.schedule, now),
            },
        },
        { returnDocument: "after" },
    )
    return claimed !== null
}

async function finishJob(jobId: string, status: "ok" | "error", startedAt: number, error?: string): Promise<void> {
    await CronJobState.updateOne(
        { jobId, lockedBy: INSTANCE },
        {
            $set: {
                lockedUntil: null,
                lockedBy: null,
                lastFinishedAt: new Date(),
                lastStatus: status,
                lastError: error ? error.slice(0, 1000) : null,
                lastDurationMs: Date.now() - startedAt,
            },
        },
    )
}

export class CronJobRunError extends Error {
    constructor(
        message: string,
        readonly status: 404 | 409,
    ) {
        super(message)
        this.name = "CronJobRunError"
    }
}

export interface ManualRunResult {
    ok: boolean
    message: string
    durationMs: number
}

/**
 * "Executar agora": executa uma rotina SALVA imediatamente, sem esperar o agendamento.
 *
 * Reivindica só o lease (nunca `nextRunAt`): a próxima execução agendada não muda. Com o lease
 * ocupado (execução em andamento em qualquer instância) recusa com 409. Funciona com a rotina
 * desativada e com o agendador desligado — a execução manual independe do agendamento.
 * Falha da rotina não lança: volta `ok: false` e fica gravada no estado, como no tick.
 */
export async function runJobNow(jobId: string, now: Date = new Date()): Promise<ManualRunResult> {
    const config = await getIntegrationConfig("crons")
    const job = config.jobs.find((candidate) => candidate.id === jobId)
    if (!job) throw new CronJobRunError("Rotina não encontrada. Salve as alterações antes de executar.", 404)

    registerBuiltInJobs()
    await dbConnect()
    try {
        await CronJobState.updateOne(
            { jobId: job.id },
            {
                $setOnInsert: {
                    scheduleSignature: scheduleSignature(job.schedule),
                    // Agendamento inválido é ignorado pelo tick; só precisa de um valor (campo obrigatório).
                    nextRunAt: validateSchedule(job.schedule) ? now : nextRunAt(job.schedule, now),
                },
            },
            { upsert: true },
        )
    } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error
    }

    const claimed = await CronJobState.findOneAndUpdate(
        { jobId: job.id, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
        { $set: { lockedUntil: new Date(now.getTime() + JOB_LEASE_MS), lockedBy: INSTANCE, lastRunAt: now } },
        { returnDocument: "after" },
    )
    if (!claimed) throw new CronJobRunError(`A rotina "${job.label}" já está em execução.`, 409)

    const startedAt = Date.now()
    dbg.step(`[manual] Executando "${job.label}"`, { jobId: job.id, instance: INSTANCE })
    try {
        const message = await executeJob(job, config.cronSecret)
        await finishJob(job.id, "ok", startedAt)
        dbg.success(`[manual] "${job.label}" concluída em ${Date.now() - startedAt} ms`, { message })
        return { ok: true, message, durationMs: Date.now() - startedAt }
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        await finishJob(job.id, "error", startedAt, message)
        dbg.error(`[manual] "${job.label}" falhou`, error)
        logger.error({ err: error, jobId: job.id }, "[scheduler] Execução manual de rotina falhou")
        return { ok: false, message, durationMs: Date.now() - startedAt }
    }
}

export interface TickResult {
    skipped?: "disabled"
    executed: string[]
}

export async function runSchedulerTick(now: Date = new Date()): Promise<TickResult> {
    const config = await getIntegrationConfig("crons")
    if (!config.schedulerEnabled) return { skipped: "disabled", executed: [] }

    await dbConnect()
    const executed: string[] = []

    for (const job of config.jobs) {
        if (!job.enabled || validateSchedule(job.schedule)) continue
        await syncJobState(job, now)
        if (isOutsideWindow(job.schedule, now)) {
            await deferOutsideWindow(job, now)
            continue
        }
        if (!(await claimJob(job, now))) continue

        executed.push(job.id)
        const startedAt = Date.now()
        dbg.step(`Executando "${job.label}"`, { jobId: job.id, instance: INSTANCE })
        try {
            const message = await executeJob(job, config.cronSecret)
            await finishJob(job.id, "ok", startedAt)
            dbg.success(`"${job.label}" concluída em ${Date.now() - startedAt} ms`, { message })
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            await finishJob(job.id, "error", startedAt, message)
            dbg.error(`"${job.label}" falhou`, error)
            logger.error({ err: error, jobId: job.id }, "[scheduler] Rotina agendada falhou")
        }
    }

    // Fila do Agente Garimpeiro (ZC-50): a cada tick, reconcilia turnos interrompidos e inicia os da fila (até o limite
    // de simultâneos no processo). Só reivindica e dispara: os turnos rodam em segundo plano no processo.
    try {
        const { pumpGarimpeiroQueue } = await import("@/features/garimpeiro/services/queue")
        await pumpGarimpeiroQueue(now)
    } catch (error) {
        logger.error({ err: error }, "[scheduler] Falha ao andar a fila do Agente Garimpeiro")
    }

    return { executed }
}

/**
 * Registra as rotinas internas nativas. Idempotente. Chamado pelo tick periódico
 * (`startCronScheduler`) e pela rota `/api/routines/scheduler-tick` (Vercel Cron), onde o
 * `instrumentation.ts` não inicia o agendador em processo.
 */
export function registerBuiltInJobs(): void {
    if (internalRunners.has(HEALTH_CHECK_JOB_ID)) return
    registerInternalJob(HEALTH_CHECK_JOB_ID, async () => {
        const { runAllIntegrationHealthChecks } = await import("../services/integration-test-runner")
        const results = await runAllIntegrationHealthChecks()
        const failing = Object.entries(results).filter(([, r]) => !r.ok).map(([id]) => id)
        return failing.length ? `Com falha: ${failing.join(", ")}` : "Todas as integrações OK"
    })
    registerInternalJob(PRICE_VIGENCIA_JOB_ID, async () => {
        const { notifyPriceVigencia } = await import("@/features/products/services/price-vigencia-job")
        return notifyPriceVigencia()
    })
    registerInternalJob(CLASSIFICADOR_JOB_ID, async () => {
        const { classifyAllCompanies } = await import("@/features/classificador/services/classification-service")
        return classifyAllCompanies()
    })
    registerInternalJob(PORTFOLIO_COVERAGE_JOB_ID, async () => {
        const { runCoverageTransitions } = await import("@/features/portfolios/services/coverage-service")
        return runCoverageTransitions()
    })
    registerInternalJob(PORTFOLIO_RETURN_JOB_ID, async () => {
        const { runReturnToBolsao } = await import("@/features/portfolios/services/return-job")
        return runReturnToBolsao()
    })
    registerInternalJob(CONVERSATION_RESERVATION_JOB_ID, async () => {
        const { runCampaignReservations } = await import("@/features/conversations/services/campaign-reservation")
        return runCampaignReservations()
    })
    registerInternalJob(PORTFOLIO_IMPORTANCE_JOB_ID, async () => {
        const { recalculateAllCompanies } = await import("@/features/client-importance/services/importance-service")
        return recalculateAllCompanies()
    })
    registerInternalJob(MORNING_SUMMARY_JOB_ID, async () => {
        const { runMorningSummaries } = await import("@/features/my-day/services/morning-summary-job")
        return runMorningSummaries()
    })
    registerInternalJob(VISITS_JOB_ID, async () => {
        const { runVisitRoutine } = await import("@/features/visits/services/visit-job")
        return runVisitRoutine()
    })
    registerInternalJob(ALERTS_JOB_ID, async () => {
        const { runAlertRoutine } = await import("@/features/alerts/services/alert-job")
        return runAlertRoutine()
    })
    registerInternalJob(SALES_AGENT_KNOWLEDGE_JOB_ID, async () => {
        const { runKnowledgeReading } = await import("@/features/sales-agent/knowledge/reading-service")
        return runKnowledgeReading()
    })
    registerInternalJob(SALES_AGENT_KNOWLEDGE_CLEANUP_JOB_ID, async () => {
        const { runKnowledgeCleanup } = await import("@/features/sales-agent/knowledge/cleanup-service")
        return runKnowledgeCleanup()
    })
    registerInternalJob(WHATSAPP_WEB_HISTORY_JOB_ID, async () => {
        const { resumeHistorySyncs } = await import("@/features/whatsapp/evolution/server/history-sync")
        return resumeHistorySyncs()
    })
    registerInternalJob(ENGRAMIND_PENDING_WRITES_JOB_ID, async () => {
        const { flushPendingWrites } = await import("@/features/engramind/server/pending-writes")
        const result = await flushPendingWrites()
        return `${result.delivered} entregue(s), ${result.failed} recusada(s), ${result.remaining} na fila`
    })
    registerInternalJob(GARIMPEIRO_JOB_ID, async () => {
        const { enqueueGarimpeiroCycle } = await import("@/features/garimpeiro/services/queue")
        return enqueueGarimpeiroCycle()
    })
    registerInternalJob(PAYMENTS_JOB_ID, async () => {
        const { describeRoutineSummary, runBillingRoutine } = await import("@/features/billing/services/billing-routine")
        return describeRoutineSummary(await runBillingRoutine())
    })
    registerInternalJob(FX_PTAX_JOB_ID, async () => {
        const { runFxPtaxRoutine } = await import("@/features/ai-billing/server/fx")
        return runFxPtaxRoutine()
    })
    registerInternalJob(AI_SUBSCRIPTION_DAYS_JOB_ID, async () => {
        const { runSubscriptionDaysRoutine } = await import("@/features/ai-billing/server/subscription-days")
        return runSubscriptionDaysRoutine()
    })
}

let started = false

/** Inicia o tick periódico. Idempotente; chamado em `instrumentation.ts` (fora da Vercel). */
export function startCronScheduler(): void {
    if (started) return
    started = true
    logger.info({ instance: INSTANCE }, "[scheduler] Agendador interno iniciado (liga/desliga em Integrações › Crons)")

    registerBuiltInJobs()

    const tick = () => {
        runSchedulerTick().catch((error) => logger.error({ err: error }, "[scheduler] Falha no tick do agendador"))
    }
    // Alinha ao início do próximo minuto para que "17:30" dispare às 17:30:0x.
    const delay = SCHEDULER_TICK_MS - (Date.now() % SCHEDULER_TICK_MS) + 1000
    const first = setTimeout(() => {
        tick()
        const interval = setInterval(tick, SCHEDULER_TICK_MS)
        interval.unref?.()
    }, delay)
    first.unref?.()
}
