import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { GarimpeiroRun, type IGarimpeiroRun } from "@/lib/db/models/GarimpeiroRun"
import { GarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import { loggerFor } from "@/lib/logger"
import { loadAiFeature } from "@/features/ai/server/settings"
import { PlanLimitError } from "@/features/company-plan/services/plan-limits"
import { GARIMPEIRO_ABORT_GRACE_MS, GARIMPEIRO_HEARTBEAT_MS, GARIMPEIRO_TIMEOUT_MAX } from "../constants"
import { publishRunUpdated } from "../services/events"
import { consumeRunQuota } from "../services/plan"
import { appendStep } from "../services/run-service"
import { executeGarimpeiroTurn, type TurnOutcome } from "./turn"

/**
 * Ciclo de vida de UM turno do Agente Garimpeiro (ZC-50), em segundo plano no processo: conta a execução (as três
 * janelas, tudo ou nada; limite atingido → recusada sem contar), mantém o batimento a cada 15 s, aplica o tempo-limite
 * configurado com teto técnico de 15 min e, interrompido, fecha o turno depois de 15 s mesmo que o motor ignore o
 * sinal (libera a vaga). Grava o resultado e avisa as telas.
 */

/** Teto técnico do turno, mesmo que o limite configurável aumente. */
export const GARIMPEIRO_TURN_TIMEOUT_MS = GARIMPEIRO_TIMEOUT_MAX * 60_000

const TIMEOUT_MESSAGE = "Tempo-limite do turno atingido: a execução foi encerrada"

function closeAfterAbort(signal: AbortSignal, graceMs: number): Promise<TurnOutcome> {
    return new Promise((resolve) => {
        const fire = () => setTimeout(() => resolve({ resultado: "falha", resumo: null, clientId: null, leadId: null, erro: TIMEOUT_MESSAGE }), graceMs).unref?.()
        if (signal.aborted) fire()
        else signal.addEventListener("abort", fire, { once: true })
    })
}

export async function runGarimpeiroTurn(run: IGarimpeiroRun, controller: AbortController, options: { graceMs?: number } = {}): Promise<void> {
    await dbConnect()
    const companyId = String(run.companyId)
    const log = loggerFor({ companyId, module: "garimpeiro", runId: String(run._id) })
    const startedAt = run.startedAt ? new Date(run.startedAt) : new Date()
    const heartbeat = setInterval(() => {
        void GarimpeiroRun.updateOne({ _id: run._id, status: "executando" }, { $set: { heartbeatAt: new Date() } }).catch(() => undefined)
    }, GARIMPEIRO_HEARTBEAT_MS)
    heartbeat.unref?.()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
        try {
            await consumeRunQuota(companyId)
        } catch (error) {
            const motivo = error instanceof PlanLimitError ? error.message : "Não foi possível conferir os limites do plano agora; a execução foi recusada"
            if (!(error instanceof PlanLimitError)) log.error({ err: error }, "[garimpeiro] Falha ao contar a execução no plano")
            await GarimpeiroRun.updateOne({ _id: run._id }, { $set: { status: "recusada", pendente: false, motivoRecusa: motivo, finishedAt: new Date(), durationMs: 0 } })
            await publishRunUpdated(companyId, String(run._id), "recusada").catch(() => undefined)
            return
        }
        const feature = (await loadAiFeature("garimpeiro")).settings
        const timeoutMs = Math.min(feature.timeoutMinutes * 60_000, GARIMPEIRO_TURN_TIMEOUT_MS)
        timer = setTimeout(() => controller.abort(), timeoutMs)
        timer.unref?.()
        const outcome = await Promise.race([
            executeGarimpeiroTurn({ run, feature, signal: controller.signal }).catch((error: unknown): TurnOutcome => {
                log.error({ err: error }, "[garimpeiro] Turno falhou")
                return { resultado: "falha", resumo: null, clientId: null, leadId: null, erro: controller.signal.aborted ? TIMEOUT_MESSAGE : "O turno falhou; a empresa volta a ser garimpada no próximo ciclo" }
            }),
            closeAfterAbort(controller.signal, options.graceMs ?? GARIMPEIRO_ABORT_GRACE_MS),
        ])
        const finishedAt = new Date()
        await GarimpeiroRun.updateOne(
            { _id: run._id },
            {
                $set: {
                    status: outcome.resultado === "falha" ? "erro" : "concluida",
                    pendente: false,
                    resultado: outcome.resultado,
                    resumo: outcome.resumo,
                    clientId: outcome.clientId ? new Types.ObjectId(outcome.clientId) : null,
                    leadId: outcome.leadId ? new Types.ObjectId(outcome.leadId) : null,
                    erro: outcome.erro ?? null,
                    finishedAt,
                    durationMs: finishedAt.getTime() - startedAt.getTime(),
                },
            },
        )
        if (outcome.erro) await appendStep(run._id, { tipo: "erro", rotulo: "Turno encerrado", detalhe: outcome.erro, durationMs: null }).catch(() => undefined)
        await GarimpeiroSettings.updateOne({ companyId: run.companyId }, { $set: { ultimaExecucaoEm: finishedAt } })
        log.info({ resultado: outcome.resultado, durationMs: finishedAt.getTime() - startedAt.getTime() }, "[garimpeiro] Turno concluído")
        await publishRunUpdated(companyId, String(run._id), outcome.resultado === "falha" ? "erro" : "concluida").catch(() => undefined)
    } finally {
        clearInterval(heartbeat)
        if (timer) clearTimeout(timer)
    }
}
