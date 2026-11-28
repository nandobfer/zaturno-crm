import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { SalesAgentSimulationLog } from "@/lib/db/models/SalesAgentSimulationLog"
import { loggerFor } from "@/lib/logger"
import { runAfterResponse } from "@/lib/after-response"
import { loadAiFeature } from "@/features/ai/server/settings"
import {
    configDiff,
    enforceDocumentLimit,
    sanitize,
    SIMULATION_LOG_FIELD_MAX,
    SIMULATION_LOG_PROMPT_MAX,
    simulationLogDays,
    simulationPurgeAt,
    stableHash,
    TruncationTracker,
} from "../../utils/simulation-log-limits"
import type { SimulationLogDraft } from "./collector"

/**
 * Gravação do log do Simulador (ZC-70). A montagem do documento (cópia sanitizada e cortada) acontece na hora, antes da
 * resposta sair; a gravação roda depois da resposta (`runAfterResponse`) e NUNCA lança: qualquer falha vira aviso no log
 * do servidor, e a resposta do Simulador não muda. A retenção é lida no momento da gravação.
 */

export interface SimulationLogDocument {
    companyId: string
    userId: string | null
    perfis: string[]
    viewAs: boolean
    sessaoId: string
    turno: number | null
    duracaoMs: number
    entrada: Record<string, unknown>
    config: Record<string, unknown> | null
    configOrigem: "editor" | "salva"
    configHash: string | null
    modelo: Record<string, unknown> | null
    chamadas: Array<Record<string, unknown> & { tentativas: Array<Record<string, unknown> & { passos: Array<Record<string, unknown>> }> }>
    tokensTotal: { entrada: number; saida: number }
    custoTotalUsd: number | null
    ferramentas: Array<Record<string, unknown>>
    resultado: Record<string, unknown> | null
    falha: SimulationLogDraft["falha"]
    truncado: boolean
    truncadoCampos: string[]
    createdAt: Date
}

type Attempt = SimulationLogDraft["chamadas"][number]["tentativas"][number]

/** Rascunho → documento: cópia sanitizada, com os tetos por campo e do documento aplicados. Pura (exceto o relógio). */
export function buildSimulationLogDocument(draft: SimulationLogDraft, now = new Date()): SimulationLogDocument {
    const tracker = new TruncationTracker()
    const copy = sanitize(draft)
    let entrada = 0
    let saida = 0
    let custo: number | null = null
    const chamadas = copy.chamadas.map((call, ci) => ({
        ...call,
        instrucoes: call.instrucoes == null ? null : tracker.text(`chamadas.${ci}.instrucoes`, call.instrucoes, SIMULATION_LOG_PROMPT_MAX),
        prompt: call.prompt == null ? null : tracker.text(`chamadas.${ci}.prompt`, call.prompt, SIMULATION_LOG_PROMPT_MAX),
        tentativas: call.tentativas.map((attempt: Attempt, ai) => {
            entrada += attempt.tokens?.input ?? 0
            saida += attempt.tokens?.output ?? 0
            if (typeof attempt.costUsd === "number") custo = (custo ?? 0) + attempt.costUsd
            return {
                ...attempt,
                passos: attempt.passos.map((step, si) => ({
                    ...step,
                    texto: tracker.text(`chamadas.${ci}.tentativas.${ai}.passos.${si}.texto`, step.texto, SIMULATION_LOG_FIELD_MAX),
                    ferramentas: step.ferramentas.map((tool, ti) => ({
                        nome: tool.nome,
                        entrada: tracker.value(`chamadas.${ci}.tentativas.${ai}.passos.${si}.ferramentas.${ti}.entrada`, tool.entrada, SIMULATION_LOG_FIELD_MAX),
                        saida: tracker.value(`chamadas.${ci}.tentativas.${ai}.passos.${si}.ferramentas.${ti}.saida`, tool.saida, SIMULATION_LOG_FIELD_MAX),
                    })),
                })),
            }
        }),
    }))
    const doc: SimulationLogDocument = {
        companyId: copy.companyId,
        userId: copy.userId,
        perfis: copy.perfis,
        viewAs: copy.viewAs,
        sessaoId: copy.sessaoId,
        turno: copy.turno,
        duracaoMs: now.getTime() - draft.startedAt,
        entrada: copy.entrada,
        config: (copy.config as Record<string, unknown> | null) ?? null,
        configOrigem: copy.configOrigem,
        configHash: copy.config ? stableHash(copy.config) : null,
        modelo: copy.modelo,
        chamadas: chamadas as unknown as SimulationLogDocument["chamadas"],
        tokensTotal: { entrada, saida },
        custoTotalUsd: custo,
        ferramentas: copy.ferramentas as Array<Record<string, unknown>>,
        resultado: copy.resultado,
        falha: copy.falha,
        truncado: false,
        truncadoCampos: [],
        createdAt: now,
    }
    enforceDocumentLimit(doc as unknown as Parameters<typeof enforceDocumentLimit>[0], tracker)
    doc.truncadoCampos = tracker.campos
    doc.truncado = tracker.campos.length > 0
    return doc
}

async function savedConfigOf(companyId: string): Promise<unknown> {
    const { loadSalesAgentSettings } = await import("../settings-service")
    return (await loadSalesAgentSettings(companyId)).config
}

/** Grava o documento com o prazo da retenção vigente. Nunca lança. */
export async function recordSimulationLog(doc: SimulationLogDocument): Promise<boolean> {
    const log = loggerFor({ module: "sales-agent", feature: "simulator-log", companyId: doc.companyId })
    try {
        await dbConnect()
        const days = simulationLogDays(await loadAiFeature("sales-agent").then((feature) => feature.settings).catch(() => null))
        // Configuração salva no momento da gravação, para comparar com a usada no turno (falha = sem comparação).
        const saved = await savedConfigOf(doc.companyId).catch(() => null)
        const savedSanitized = saved ? sanitize(saved) : null
        await SalesAgentSimulationLog.create({
            ...doc,
            companyId: new Types.ObjectId(doc.companyId),
            configSalvaHash: savedSanitized ? stableHash(savedSanitized) : null,
            configDiff: savedSanitized && doc.config ? configDiff(savedSanitized, doc.config) : [],
            purgeAt: simulationPurgeAt(doc.createdAt, days),
        })
        return true
    } catch (error) {
        log.warn({ err: error instanceof Error ? error.message : String(error), sessaoId: doc.sessaoId, turno: doc.turno }, "[sales-agent] Falha ao gravar o log do Simulador")
        return false
    }
}

/** Monta o documento agora (cópia) e agenda a gravação para depois da resposta. Nunca lança. */
export function scheduleSimulationLog(draft: SimulationLogDraft): void {
    let doc: SimulationLogDocument
    try {
        doc = buildSimulationLogDocument(draft)
    } catch (error) {
        loggerFor({ module: "sales-agent", feature: "simulator-log", companyId: draft.companyId }).warn({ err: error instanceof Error ? error.message : String(error) }, "[sales-agent] Falha ao montar o log do Simulador")
        return
    }
    runAfterResponse("sales-agent-simulation-log", () => recordSimulationLog(doc))
}
