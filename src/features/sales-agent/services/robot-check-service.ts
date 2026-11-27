import { AiProviderError } from "@/lib/ai/errors"
import { askJevSystemOne } from "@/lib/ai/jev"
import { generateAi } from "@/lib/ai/generate"
import type { AiModelChoice } from "@/lib/ai/fallback"
import type { AiProviderId } from "@/lib/ai/providers"
import { fallbackChoices, type SalesAgentFeatureSettings } from "@/features/ai/schemas"
import type { RobotCheckPort, RobotPortResult } from "../engine/robot-check"
import { buildRobotState, parseRobotJevAnswer, parseRobotTextOutput, robotJevQuestion, robotTextInstructions, ROBOT_CHECK_DEADLINE_MS, ROBOT_DEADLINE_ERROR, ROBOT_QUESTION_ID } from "../utils/jev-robot"
import { jevSettingsOf } from "./jev-decision-service"

/**
 * Verificador "é robô?" do uso "Agente Atendente" (ZC-69, SOMENTE servidor). D6 (dono em 27/11/2026): o padrão é o
 * JEV do card "Decisões com o JEV" — com o card desligado não há verificador e valem só os sinais do CRM. "O mesmo do
 * agente" e "Outro provedor" usam modelos de texto, sempre numa chamada própria antes de abrir o atendimento (D9).
 */

export type RobotChecker =
    | { fonte: "jev"; model: string; fallbackModels: string[] }
    | { fonte: "agente" | "provedor"; provider: AiProviderId; model: string; variant: string | null; fallbacks: AiModelChoice[] }

export function robotCheckerOf(settings: SalesAgentFeatureSettings): RobotChecker | null {
    const robo = settings.robo
    if (robo.fonte === "jev") {
        const jev = jevSettingsOf(settings)
        return jev ? { fonte: "jev", model: jev.model, fallbackModels: jev.fallbackModels } : null
    }
    if (robo.fonte === "agente") {
        if (!settings.enabled || !settings.provider || !settings.model) return null
        return { fonte: "agente", provider: settings.provider, model: settings.model, variant: settings.variant, fallbacks: fallbackChoices(settings.fallbacks) }
    }
    if (!robo.provider || !robo.model) return null
    return { fonte: "provedor", provider: robo.provider, model: robo.model, variant: robo.variant, fallbacks: [] }
}

export function createRobotCheckPort(settings: SalesAgentFeatureSettings, companyId: string | null): RobotCheckPort | null {
    const checker = robotCheckerOf(settings)
    if (!checker) return null
    const instructions = settings.robo.instructions
    const usage = { feature: "sales-agent", companyId }
    return {
        fonte: checker.fonte,
        async check(request) {
            const state = buildRobotState(request)
            // Prazo TOTAL (reservas incluídas): esgotado, a chamada é cancelada e vale "indisponível" (o agente atende).
            const controller = new AbortController()
            let timer: ReturnType<typeof setTimeout> | undefined
            const deadline = new Promise<RobotPortResult>((resolve) => {
                timer = setTimeout(() => {
                    controller.abort()
                    resolve({ ok: false, error: ROBOT_DEADLINE_ERROR })
                }, ROBOT_CHECK_DEADLINE_MS)
            })
            const ask = async (): Promise<RobotPortResult> => {
                if (checker.fonte === "jev") {
                    try {
                        const response = await askJevSystemOne({ model: checker.model, fallbackModels: checker.fallbackModels, state, questions: { [ROBOT_QUESTION_ID]: robotJevQuestion(instructions) }, usage, signal: controller.signal, timeoutMs: ROBOT_CHECK_DEADLINE_MS })
                        return { ok: true, ...parseRobotJevAnswer(response.answers), modelo: response.model ?? null }
                    } catch (error) {
                        return { ok: false, error: error instanceof AiProviderError ? error.message : "Falha ao consultar o JEV" }
                    }
                }
                const result = await generateAi({
                    provider: checker.provider,
                    model: checker.model,
                    variant: checker.variant,
                    fallbacks: checker.fallbacks,
                    instructions: robotTextInstructions(instructions),
                    prompt: JSON.stringify(state),
                    timeoutMs: ROBOT_CHECK_DEADLINE_MS,
                    signal: controller.signal,
                    usage,
                }).catch((error: unknown) => ({ ok: false as const, error: error instanceof Error ? error.message : "Falha ao consultar a IA" }))
                if (!result.ok) return { ok: false, error: result.error }
                return { ok: true, resposta: parseRobotTextOutput(result.text), valor: null, modelo: checker.model }
            }
            try {
                return await Promise.race([ask(), deadline])
            } finally {
                clearTimeout(timer)
            }
        },
    }
}
