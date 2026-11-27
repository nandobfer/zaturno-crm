import { askJevSystemOne } from "@/lib/ai/jev"
import { classifyNoul, type JevBandThresholds, type JevQuestion } from "@/lib/ai/jev-decisions"
import { REASON_LINK_RULE } from "../constants"
import { bumpConsumption } from "../services/run-service"
import { bandThresholds } from "../utils/reason-check"
import type { JevVerdict } from "../utils/scoring"
import type { GarimpeiroTurnState, TurnReason } from "./types"

/**
 * Avaliador independente do Agente Garimpeiro (JEV): uma pergunta sim/não por critério (pontuação) ou por motivo de
 * desqualificação (conferência e cadastro, ZC-66). Os limiares de cada um vêm da aba global (`jevLimiares`). JEV
 * desligado, sem modelo, fora do ar, 429/529 ou falha → `null` (vale o modelo de texto).
 */
async function askVerdicts(state: GarimpeiroTurnState, resumo: string, questions: Record<string, JevQuestion>, thresholds: JevBandThresholds): Promise<Map<string, JevVerdict> | null> {
    if (!state.feature.jev.enabled || !state.feature.jev.model || !Object.keys(questions).length) return null
    try {
        const response = await askJevSystemOne({
            model: state.feature.jev.model,
            fallbackModels: state.feature.jev.fallbacks.map((item) => item.model).filter((model): model is string => Boolean(model)),
            state: { empresa: resumo },
            questions,
            usage: { feature: "garimpeiro", companyId: state.companyId },
            signal: state.signal,
        })
        await bumpConsumption(state.runId, { jev: 1 })
        const verdicts = new Map<string, JevVerdict>()
        for (const id of Object.keys(questions)) {
            const answer = response.answers[id]
            verdicts.set(id, answer?.type === "noul" ? classifyNoul(answer.noul, thresholds) : "falha")
        }
        return verdicts
    } catch {
        return null
    }
}

export function criterionVerdicts(state: GarimpeiroTurnState, resumo: string, criterios: ReadonlyArray<{ id: string; nome: string; descricao: string }>) {
    const questions = Object.fromEntries(criterios.map((item) => [item.id, { type: "noul" as const, instructions: `A empresa descrita atende a este critério? ${item.nome}${item.descricao ? ` — ${item.descricao}` : ""}` }]))
    return askVerdicts(state, resumo, questions, bandThresholds(state.feature.jevLimiares.criterios))
}

/** Pergunta do motivo: o texto, a regra de vínculo e as empresas já barradas por ele. */
export function reasonQuestion(motivo: TurnReason): JevQuestion {
    const exemplos = motivo.exemplos.map((item) => (item.sinal ? `${item.nome}: ${item.sinal}` : item.nome))
    return {
        type: "noul",
        instructions: `A empresa descrita se encaixa neste motivo de desqualificação (não serve como cliente)? ${motivo.texto}`,
        criteria: {
            true: { motivo: motivo.texto, regra: REASON_LINK_RULE, ...(exemplos.length ? { empresas_ja_barradas: exemplos } : {}) },
            false: "Nada no texto mostra a característica descrita no motivo.",
        },
    }
}

export function reasonVerdicts(state: GarimpeiroTurnState, resumo: string, motivos: readonly TurnReason[]) {
    return askVerdicts(state, resumo, Object.fromEntries(motivos.map((item) => [item.id, reasonQuestion(item)])), bandThresholds(state.feature.jevLimiares.motivos))
}
