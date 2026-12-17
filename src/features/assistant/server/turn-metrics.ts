import type { IAssistantStepStats } from "@/lib/db/models/Assistant"

/**
 * Medição por etapa do turno (ZC-91): o cronômetro começa em `markCallStart`, ligado ao `onLanguageModelCallStart` da AI
 * SDK (imediatamente antes da chamada ao provedor). O `start-step` do `fullStream` NÃO serve de início: a SDK só o
 * emite junto com o primeiro trecho do provedor, então a espera até o primeiro byte ficaria de fora. Depois vêm o
 * primeiro trecho (raciocínio, texto ou ferramenta), o primeiro texto visível e o fim (`finish-step`, com os tokens de
 * entrada, os lidos do cache, os de raciocínio e os de saída). Só números.
 */

const FIRST_CHUNK = new Set(["reasoning-start", "reasoning-delta", "text-start", "text-delta", "tool-input-start", "tool-input-delta", "tool-call"])

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null)

interface StepUsage {
    inputTokens?: unknown
    outputTokens?: unknown
    inputTokenDetails?: { cacheReadTokens?: unknown }
    outputTokenDetails?: { reasoningTokens?: unknown }
}

export interface StepRecorder {
    /** Chamada ao provedor começando (antes da espera pelo primeiro byte). */
    markCallStart(): void
    onPart(part: { type: string; text?: string; usage?: StepUsage }): void
    steps(): IAssistantStepStats[]
}

export function createStepRecorder(now: () => number = Date.now): StepRecorder {
    const steps: IAssistantStepStats[] = []
    let current: IAssistantStepStats | null = null
    let startedAt: number | null = null
    let callStartedAt: number | null = null
    const open = (at: number | null = callStartedAt) => {
        startedAt = at
        callStartedAt = null
        current = { primeiroTrechoMs: null, primeiroTextoMs: null, duracaoMs: null, entrada: null, cacheLido: null, raciocinio: null, saida: null }
        steps.push(current)
        return current
    }
    return {
        markCallStart() {
            callStartedAt = now()
        },
        onPart(part) {
            if (part.type === "start-step") {
                // Sem o início da chamada (provedor sem o callback), vale o `start-step`, que já inclui o 1º trecho.
                open(callStartedAt ?? now())
                return
            }
            if (!FIRST_CHUNK.has(part.type) && part.type !== "finish-step") return
            const step = current ?? open()
            const elapsed = startedAt == null ? null : now() - startedAt
            if (FIRST_CHUNK.has(part.type)) {
                if (step.primeiroTrechoMs == null) step.primeiroTrechoMs = elapsed
                if (part.type === "text-delta" && part.text && step.primeiroTextoMs == null) step.primeiroTextoMs = elapsed
                return
            }
            if (part.type === "finish-step") {
                const usage = part.usage ?? {}
                Object.assign(step, {
                    duracaoMs: elapsed,
                    entrada: num(usage.inputTokens),
                    cacheLido: num(usage.inputTokenDetails?.cacheReadTokens),
                    raciocinio: num(usage.outputTokenDetails?.reasoningTokens),
                    saida: num(usage.outputTokens),
                })
                current = null
                startedAt = null
            }
        },
        steps: () => steps.map((step) => ({ ...step })),
    }
}
