import { randomUUID } from "node:crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { GarimpeiroRun, type IGarimpeiroRun } from "@/lib/db/models/GarimpeiroRun"
import { GarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import { loggerFor } from "@/lib/logger"
import { isGarimpeiroGlobalOn } from "@/features/ai/server/settings"
import { GARIMPEIRO_CONCURRENCY, GARIMPEIRO_GLOBAL_OFF_REASON, GARIMPEIRO_STALE_MS } from "../constants"
import { publishRunUpdated } from "./events"
import { checkGarimpeiroPreflight } from "./preflight"

/**
 * Fila do Agente Garimpeiro no MongoDB (`garimpeiro_runs`, ZC-50; decisão do dono: produção em VPS, sem variante
 * Vercel). Cada disparo da rotina enfileira UMA execução por empresa ligada (no máximo uma pendente por empresa,
 * índice parcial único); o tick do agendador (a cada minuto, `instrumentation.ts`) anda a fila: reconcilia as
 * execuções sem batimento e reivindica as próximas, até `GARIMPEIRO_CONCURRENCY` turnos vivos neste processo.
 * Sem BullMQ, Redis nem worker dedicado.
 */

const log = loggerFor({ module: "garimpeiro" })
const store = globalThis as typeof globalThis & { __garimpeiroLive?: Map<string, AbortController>; __garimpeiroInstance?: string }
/** Turnos vivos neste processo (`runId` → controle de interrupção). */
export const liveTurns = (): Map<string, AbortController> => (store.__garimpeiroLive ??= new Map())
const instanceId = () => (store.__garimpeiroInstance ??= randomUUID())

const isDuplicate = (error: unknown) => (error as { code?: number })?.code === 11000

/** Prévia do Opex (`OPEX_PREVIEW`, caso de borda da tarefa): o agendamento não roda, nem enfileira nem anda a fila. */
export const GARIMPEIRO_PREVIEW_REASON = "Ambiente de prévia: o Agente Garimpeiro não roda aqui"
export const isPreviewEnvironment = () => Boolean(process.env.OPEX_PREVIEW?.trim()) && process.env.OPEX_PREVIEW !== "0" && process.env.OPEX_PREVIEW !== "false"

/**
 * Recusa no ciclo: a mesma empresa com o mesmo motivo da última recusa não ganha registro novo a cada disparo — a
 * última é atualizada (data e contador `repeticoes`), para não enterrar as execuções reais no histórico.
 */
async function refuse(companyId: Types.ObjectId, motivo: string, origem: IGarimpeiroRun["origem"]): Promise<void> {
    const now = new Date()
    const last = (await GarimpeiroRun.findOne({ companyId }).sort({ queuedAt: -1 }).select("_id status motivoRecusa").lean()) as Pick<IGarimpeiroRun, "_id" | "status" | "motivoRecusa"> | null
    if (last && last.status === "recusada" && last.motivoRecusa === motivo) {
        await GarimpeiroRun.updateOne({ _id: last._id }, { $set: { finishedAt: now }, $inc: { repeticoes: 1 } })
        return
    }
    const run = await GarimpeiroRun.create({ companyId, status: "recusada", pendente: false, origem, motivoRecusa: motivo, queuedAt: now, finishedAt: now, durationMs: 0 })
    await publishRunUpdated(String(companyId), String(run._id), "recusada").catch(() => undefined)
}

/**
 * Disparo da rotina `garimpeiro-prospectar`: todas as empresas ligadas. Recusadas na checagem inicial ficam no
 * histórico com o motivo e não contam no plano. Devolve o resumo exibido no resultado da rotina.
 */
export async function enqueueGarimpeiroCycle(origem: IGarimpeiroRun["origem"] = "agendada"): Promise<string> {
    if (isPreviewEnvironment()) return GARIMPEIRO_PREVIEW_REASON
    await dbConnect()
    if (!(await isGarimpeiroGlobalOn())) return GARIMPEIRO_GLOBAL_OFF_REASON
    const rows = (await GarimpeiroSettings.find({ ativo: true }).select("companyId").lean()) as Array<{ companyId: Types.ObjectId }>
    const counts = { fila: 0, recusadas: 0, pendentes: 0 }
    for (const row of rows) {
        const companyId = String(row.companyId)
        try {
            const motivo = await checkGarimpeiroPreflight(companyId)
            if (motivo) {
                await refuse(row.companyId, motivo, origem)
                counts.recusadas++
                continue
            }
            const run = await GarimpeiroRun.create({ companyId: row.companyId, status: "na_fila", pendente: true, origem, queuedAt: new Date() })
            counts.fila++
            await publishRunUpdated(companyId, String(run._id), "na_fila").catch(() => undefined)
        } catch (error) {
            if (isDuplicate(error)) {
                counts.pendentes++
                continue
            }
            log.error({ companyId, err: error }, "[garimpeiro] Falha ao enfileirar a empresa")
        }
    }
    await pumpGarimpeiroQueue()
    if (!rows.length) return "Nenhuma empresa com o Agente Garimpeiro ligado"
    return `${counts.fila} na fila · ${counts.recusadas} recusada(s) · ${counts.pendentes} já pendente(s)`
}

/** Execuções "executando" sem batimento há mais de 90 s e sem turno vivo neste processo viram erro acionável. */
export async function reconcileStaleRuns(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - GARIMPEIRO_STALE_MS)
    const stale = (await GarimpeiroRun.find({ status: "executando", heartbeatAt: { $lt: cutoff } }).select("_id companyId startedAt").lean()) as Array<Pick<IGarimpeiroRun, "_id" | "companyId" | "startedAt">>
    let count = 0
    for (const run of stale) {
        if (liveTurns().has(String(run._id))) continue
        const result = await GarimpeiroRun.updateOne(
            { _id: run._id, status: "executando", heartbeatAt: { $lt: cutoff } },
            {
                $set: {
                    status: "erro",
                    pendente: false,
                    resultado: "falha",
                    erro: "Turno interrompido (o servidor reiniciou durante a execução). A empresa volta a ser garimpada no próximo ciclo.",
                    finishedAt: now,
                    durationMs: run.startedAt ? now.getTime() - new Date(run.startedAt).getTime() : null,
                },
            },
        )
        if (result.modifiedCount) {
            count++
            log.warn({ companyId: String(run.companyId), runId: String(run._id) }, "[garimpeiro] Execução interrompida reconciliada")
            await publishRunUpdated(String(run.companyId), String(run._id), "erro").catch(() => undefined)
        }
    }
    return count
}

/** Reivindica a próxima da fila (atômico, por ordem de chegada). */
async function claimNext(now: Date): Promise<IGarimpeiroRun | null> {
    return (await GarimpeiroRun.findOneAndUpdate(
        { status: "na_fila" },
        { $set: { status: "executando", startedAt: now, heartbeatAt: now, instance: instanceId() } },
        { sort: { queuedAt: 1 }, returnDocument: "after" },
    ).lean()) as IGarimpeiroRun | null
}

const pumping = globalThis as typeof globalThis & { __garimpeiroPump?: Promise<void> | null }

/** Anda a fila (tick do agendador e logo após enfileirar). Um bombeamento por vez no processo. */
export function pumpGarimpeiroQueue(now = new Date()): Promise<void> {
    if (isPreviewEnvironment()) return Promise.resolve()
    if (pumping.__garimpeiroPump) return pumping.__garimpeiroPump
    const job = pump(now).finally(() => {
        pumping.__garimpeiroPump = null
    })
    pumping.__garimpeiroPump = job
    return job
}

async function pump(now: Date): Promise<void> {
    await dbConnect()
    await reconcileStaleRuns(now)
    while (liveTurns().size < GARIMPEIRO_CONCURRENCY) {
        const run = await claimNext(new Date())
        if (!run) return
        const companyId = String(run.companyId)
        // A configuração, o global ou o plano podem ter mudado desde o enfileiramento: confere de novo (sem contar).
        const motivo = await checkGarimpeiroPreflight(companyId)
        if (motivo) {
            await GarimpeiroRun.updateOne({ _id: run._id }, { $set: { status: "recusada", pendente: false, motivoRecusa: motivo, finishedAt: new Date(), durationMs: 0 } })
            await publishRunUpdated(companyId, String(run._id), "recusada").catch(() => undefined)
            continue
        }
        const controller = new AbortController()
        liveTurns().set(String(run._id), controller)
        await publishRunUpdated(companyId, String(run._id), "executando").catch(() => undefined)
        const { runGarimpeiroTurn } = await import("../engine/lifecycle")
        void runGarimpeiroTurn(run, controller)
            .catch((error: unknown) => log.error({ companyId, runId: String(run._id), err: error }, "[garimpeiro] Falha inesperada no turno"))
            .finally(() => {
                liveTurns().delete(String(run._id))
                // A vaga liberada já puxa a próxima da fila.
                void pumpGarimpeiroQueue().catch(() => undefined)
            })
    }
}
