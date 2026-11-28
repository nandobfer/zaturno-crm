import type { AiAttemptTrace } from "@/lib/ai/generate"
import type { BrainObserver } from "../../engine/ai-brain"
import type { AgentBrain, BrainDecision } from "../../engine/types"

/**
 * Coletor do log do Simulador (ZC-70): acumula, em memória e durante o turno, tudo o que o log grava. O `simulateTurn`
 * preenche entrada, configuração, resultado e falha; o embrulho do cérebro registra cada chamada ao modelo (dica,
 * decisão ou erro, duração) e o observador recebe o prompt enviado e cada tentativa (principal e reservas).
 */

export interface SimulationCall {
    ordem: number
    dica: string | null
    apresentados: Array<{ id: string; nome: string }>
    instrucoes: string | null
    prompt: string | null
    decisao: BrainDecision | null
    erro: string | null
    duracaoMs: number
    tentativas: AiAttemptTrace[]
}

export interface SimulationFailure {
    codigo: string | null
    status: number | null
    mensagem: string
    etapa: string
}

export interface SimulationLogDraft {
    companyId: string
    userId: string | null
    perfis: string[]
    viewAs: boolean
    sessaoId: string
    turno: number | null
    startedAt: number
    /** Etapa em andamento (vai à falha). */
    etapa: string
    entrada: Record<string, unknown>
    config: unknown
    configOrigem: "editor" | "salva"
    modelo: Record<string, unknown> | null
    chamadas: SimulationCall[]
    ferramentas: unknown[]
    resultado: Record<string, unknown> | null
    falha: SimulationFailure | null
}

export interface SimulationCollector {
    draft: SimulationLogDraft
    observer: BrainObserver
    wrapBrain(brain: AgentBrain): AgentBrain
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

export function createSimulationCollector(base: Pick<SimulationLogDraft, "companyId" | "userId" | "perfis" | "viewAs" | "sessaoId" | "turno" | "configOrigem">): SimulationCollector {
    const draft: SimulationLogDraft = {
        ...base,
        startedAt: Date.now(),
        etapa: "inicio",
        entrada: {},
        config: null,
        modelo: null,
        chamadas: [],
        ferramentas: [],
        resultado: null,
        falha: null,
    }
    const newCall = (): SimulationCall => {
        const call: SimulationCall = { ordem: draft.chamadas.length + 1, dica: null, apresentados: [], instrucoes: null, prompt: null, decisao: null, erro: null, duracaoMs: 0, tentativas: [] }
        draft.chamadas.push(call)
        return call
    }
    const current = () => draft.chamadas[draft.chamadas.length - 1] ?? newCall()
    const observer: BrainObserver = {
        onPrompt: ({ instrucoes, prompt }) => {
            const call = current()
            call.instrucoes = instrucoes
            call.prompt = prompt
        },
        onAttempt: (attempt) => {
            current().tentativas.push(attempt)
        },
    }
    const wrapBrain = (brain: AgentBrain): AgentBrain => ({
        async decide(request) {
            const call = newCall()
            call.dica = request.dica
            call.apresentados = request.apresentados.map((product) => ({ id: product.id, nome: product.nome }))
            const started = Date.now()
            try {
                const result = await brain.decide(request)
                if (result.ok) call.decisao = result.decision
                else call.erro = result.error
                return result
            } catch (error) {
                call.erro = message(error)
                throw error
            } finally {
                call.duracaoMs = Date.now() - started
            }
        },
    })
    return { draft, observer, wrapBrain }
}

/** Erro do turno → falha do log (DomainError traz status e código). */
export function failureOf(error: unknown, etapa: string): SimulationFailure {
    const domain = error as { status?: unknown; code?: unknown }
    return {
        codigo: typeof domain?.code === "string" ? domain.code : null,
        status: typeof domain?.status === "number" ? domain.status : null,
        mensagem: message(error),
        etapa,
    }
}
