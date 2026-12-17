import type { IAssistantStepStats } from "@/lib/db/models/Assistant"

/**
 * Medição por etapa do turno (ZC-91), a partir das partes do `fullStream` da AI SDK: início da etapa (`start-step`),
 * primeiro trecho do provedor (raciocínio, texto ou ferramenta), primeiro texto visível e o fim (`finish-step`, com os
 * tokens de entrada, os lidos do cache, os de raciocínio e os de saída). Só números.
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
    onPart(part: { type: string; text?: string; usage?: StepUsage }): void
    steps(): IAssistantStepStats[]
}

export function createStepRecorder(now: () => number = Date.now): StepRecorder {
    const steps: IAssistantStepStats[] = []
    let current: IAssistantStepStats | null = null
    let startedAt: number | null = null
    const open = () => {
        current = { primeiroTrechoMs: null, primeiroTextoMs: null, duracaoMs: null, entrada: null, cacheLido: null, raciocinio: null, saida: null }
        steps.push(current)
        return current
    }
    return {
        onPart(part) {
            if (part.type === "start-step") {
                startedAt = now()
                open()
                return
            }
            const elapsed = startedAt == null ? null : now() - startedAt
            if (FIRST_CHUNK.has(part.type)) {
                const step = current ?? open()
                if (step.primeiroTrechoMs == null) step.primeiroTrechoMs = elapsed
                if (part.type === "text-delta" && part.text && step.primeiroTextoMs == null) step.primeiroTextoMs = elapsed
                return
            }
            if (part.type === "finish-step") {
                const step = current ?? open()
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
