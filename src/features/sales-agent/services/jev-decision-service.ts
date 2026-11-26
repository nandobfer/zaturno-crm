import { AiProviderError } from "@/lib/ai/errors"
import { askJevSystemOne } from "@/lib/ai/jev"
import type { JevDecisionSettings } from "@/features/ai/schemas"
import type { DecisionPort } from "../engine/types"
import { buildJevTurnQuestions, buildJevTurnState, hasJudgeableText, parseJevTurnAnswers } from "../utils/jev-turn"

/**
 * Decisões com o JEV do uso "Agente Vendedor": `null` quando desligadas (ou sem modelo).
 */
export function jevSettingsOf(settings: { jev?: JevDecisionSettings }): { model: string; fallbackModels: string[] } | null {
    if (!settings.jev?.enabled || !settings.jev.model) return null
    return { model: settings.jev.model, fallbackModels: (settings.jev.fallbacks ?? []).flatMap((item) => (item.model ? [item.model] : [])) }
}

/**
 * Porta das decisões do JEV nos pontos fixos do turno (SOMENTE servidor): uma requisição por turno
 * com todas as perguntas (prazo padrão de 3 s). Nunca lança — falha vira `{ ok: false }` e vale a
 * decisão do modelo. A versão que respondeu (`model`) vai ao veredito.
 */
export function createJevDecisionPort(settings: { model: string; fallbackModels?: readonly string[] | null; companyId: string | null; feature?: string }): DecisionPort {
    return {
        async decideTurn(request) {
            if (!hasJudgeableText(request)) return { ok: "skipped" }
            try {
                const response = await askJevSystemOne({
                    model: settings.model,
                    fallbackModels: settings.fallbackModels ?? [],
                    state: buildJevTurnState(request),
                    questions: buildJevTurnQuestions(request.context),
                    usage: { feature: settings.feature ?? "sales-agent", companyId: settings.companyId },
                })
                return { ok: true, verdict: parseJevTurnAnswers(response.answers, request.context, response.model ?? null) }
            } catch (error) {
                return { ok: false, error: error instanceof AiProviderError ? error.message : "Falha ao consultar o JEV" }
            }
        },
    }
}
