import { hasToolCall, isStepCount } from "ai"
import type { IGarimpeiroRun } from "@/lib/db/models/GarimpeiroRun"
import { generateAi } from "@/lib/ai/generate"
import type { AiFailureKind } from "@/lib/ai/fallback"
import { loggerFor } from "@/lib/logger"
import { createSearchEngineChain, searchEngineList } from "@/lib/web-search"
import { fallbackChoices, type GarimpeiroFeatureSettings } from "@/features/ai/schemas"
import { assertGarimpeiroChannelSelection, garimpeiroTurnChannels } from "@/features/engramind/constants"
import { getMemoryContext } from "@/features/engramind/server/memory-context"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import type { GarimpeiroRunResult } from "../constants"
import { GARIMPEIRO_MAX_STEPS } from "../constants"
import { activeReasonRefs, reasonExamples } from "../services/reason-service"
import { bumpConsumption } from "../services/run-service"
import { activeCriteria, loadGarimpeiroSettings } from "../services/settings-store"
import { garimpeiroCompanyContext } from "../services/system-context"
import { garimpeiroFillableFields } from "../utils/fillable-fields"
import { buildGarimpeiroInstructions } from "./prompt"
import { buildGarimpeiroTools } from "./tools"
import type { GarimpeiroTurnState } from "./types"

/**
 * Motor do turno do Agente Garimpeiro (ZC-50): monta o contexto (critérios, mínima, dados, motivos ativos e as
 * memórias do agente no Engramind), roda o modelo com as ferramentas até `encerrar_turno` (teto de passos) e devolve
 * o resultado. O fallback de modelo só assume enquanto nenhuma ferramenta com efeito rodou.
 */
export interface TurnOutcome {
    resultado: GarimpeiroRunResult
    resumo: string | null
    clientId: string | null
    leadId: string | null
    erro?: string | null
}

/** Mensagem acionável por tipo de falha do modelo, sem nome de provedor nem texto cru da API. */
export function turnFailureMessage(failure: AiFailureKind): string {
    if (failure === "aborted") return "A execução foi interrompida antes de terminar"
    if (failure === "invalid") return "O modelo devolveu uma resposta inválida; a empresa volta a ser garimpada no próximo ciclo"
    return "O provedor de IA do Agente Garimpeiro não respondeu (chave, limite ou indisponibilidade). Confira o modelo em Integrações › Agentes; a empresa volta a ser garimpada no próximo ciclo"
}

export interface TurnInput {
    run: Pick<IGarimpeiroRun, "_id" | "companyId">
    feature: GarimpeiroFeatureSettings
    signal: AbortSignal
}

export async function executeGarimpeiroTurn({ run, feature, signal }: TurnInput): Promise<TurnOutcome> {
    const companyId = String(run.companyId)
    const ctx = await garimpeiroCompanyContext(companyId)
    if (!ctx) return { resultado: "falha", resumo: null, clientId: null, leadId: null, erro: "Empresa inativa" }
    if (!feature.provider || !feature.model) return { resultado: "falha", resumo: null, clientId: null, leadId: null, erro: "Modelo do Agente Garimpeiro não configurado" }
    const settings = await loadGarimpeiroSettings(companyId)
    const refs = await activeReasonRefs(companyId)
    const exemplos = await reasonExamples(companyId, refs.map((item) => item.id))
    const motivos = refs.map((item) => ({ ...item, exemplos: exemplos.get(item.id) ?? [] }))
    const camposFicha = garimpeiroFillableFields(await getActiveCustomFields(companyId, "clientes"))
    const memorias = await getMemoryContext(companyId, garimpeiroTurnChannels(companyId), { agent: "garimpeiro", validate: (channels) => assertGarimpeiroChannelSelection(channels, companyId) })
    const countUsage = (usage: { inputTokens: number; outputTokens: number }) => void bumpConsumption(run._id, { tokensEntrada: usage.inputTokens, tokensSaida: usage.outputTokens }).catch(() => undefined)
    // Motores na ordem das tentativas (ZC-85); o Nativo lê o modelo da tentativa em andamento na hora de cada busca.
    const engine = createSearchEngineChain(searchEngineList(feature), { companyId, feature: "garimpeiro", modelo: () => state.modelo, onUsage: countUsage })
    const state: GarimpeiroTurnState = {
        runId: run._id,
        companyId,
        ctx,
        feature,
        settings,
        camposFicha,
        engine,
        modelo: null,
        signal,
        approved: new Map(),
        motivos,
        cleared: new Map(),
        validWhatsapp: new Set(),
        delivered: null,
        sideEffects: false,
        buscas: { ok: 0, falhas: 0 },
        resumo: null,
    }
    const instructions = buildGarimpeiroInstructions({
        empresa: ctx.company.nome,
        instrucoes: feature.instructions,
        criterios: activeCriteria(settings).map((item) => ({ id: String(item._id), nome: item.nome, descricao: item.descricao ?? "", peso: item.peso })),
        pontuacaoMinima: settings.pontuacaoMinima ?? 0,
        dadosObrigatorios: feature.dadosObrigatorios,
        dadosOpcionais: feature.dadosOpcionais,
        camposFicha,
        motivos,
        memorias: memorias.block,
        jev: feature.jev.enabled,
    })
    const result = await generateAi({
        provider: feature.provider,
        model: feature.model,
        variant: feature.variant,
        temperature: feature.temperature,
        maxOutputTokens: feature.maxOutputTokens,
        fallbacks: fallbackChoices(feature.fallbacks),
        canFallback: () => !state.sideEffects,
        onAttemptStart: (choice) => {
            state.modelo = choice
        },
        onFallback: () => {
            // O novo provedor pode ter busca nativa: os motores pulados na tentativa anterior voltam a valer.
            engine.resetAttempt()
            state.approved.clear()
            state.cleared.clear()
            state.validWhatsapp.clear()
            state.resumo = null
        },
        instructions,
        prompt: "Comece a garimpagem desta execução seguindo o roteiro.",
        tools: buildGarimpeiroTools(state),
        toolChoice: "required",
        stopWhen: [hasToolCall("encerrar_turno"), isStepCount(GARIMPEIRO_MAX_STEPS)],
        // O tempo-limite do turno é do ciclo de vida (sinal); aqui só o teto de cada tentativa.
        timeoutMs: feature.timeoutMinutes * 60_000,
        signal,
        usage: { feature: "garimpeiro", companyId },
        onUsage: countUsage,
    })
    const delivered = state.delivered
    if (delivered) return { resultado: "entregue", resumo: state.resumo, clientId: delivered.clientId, leadId: delivered.leadId }
    if (!result.ok) {
        // Busca indisponível o turno inteiro: "sem resultado" (contada), não erro do agente.
        if (state.buscas.ok === 0 && state.buscas.falhas > 0) return { resultado: "sem_resultado", resumo: "O motor de busca ficou indisponível durante a execução", clientId: null, leadId: null }
        // O detalhe do provedor fica só no log: a execução (tela e MCP) recebe a mensagem humana do tipo de falha.
        loggerFor({ companyId, module: "garimpeiro", runId: String(run._id) }).warn({ failure: result.failure, err: result.error }, "[garimpeiro] O modelo falhou no turno")
        return { resultado: "falha", resumo: state.resumo, clientId: null, leadId: null, erro: signal.aborted ? "Tempo-limite do turno atingido: a execução foi encerrada" : turnFailureMessage(result.failure) }
    }
    return { resultado: "sem_resultado", resumo: state.resumo ?? (state.buscas.ok === 0 && state.buscas.falhas > 0 ? "O motor de busca ficou indisponível durante a execução" : null), clientId: null, leadId: null }
}
