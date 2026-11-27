import { Types } from "mongoose"
import { GarimpeiroProspect } from "@/lib/db/models/GarimpeiroProspect"
import { GarimpeiroReason } from "@/lib/db/models/GarimpeiroReason"
import { GarimpeiroRun } from "@/lib/db/models/GarimpeiroRun"
import type { DiscardReason } from "../constants"
import { activeReasonRefs } from "../services/reason-service"
import { appendCandidate } from "../services/run-service"
import { prospectKey } from "../utils/scoring"
import type { GarimpeiroTurnState, TurnReason } from "./types"

/**
 * Descarte de uma candidata do Agente Garimpeiro: `garimpeiro_prospects` (não volta a ser avaliada, com o `motivoId`
 * quando foi um motivo de desqualificação — ZC-66) e a candidata na execução. Usado pela ferramenta de descarte, pela
 * pontuação, pela conferência dos motivos e pelo cadastro (o mesmo registro nos quatro).
 */
export async function recordDiscard(state: GarimpeiroTurnState, input: { nome: string; site: string | null; motivo: DiscardReason; motivoId: string | null; detalhe: string }): Promise<void> {
    const key = prospectKey(input.nome, input.site)
    const motivoId = input.motivoId && Types.ObjectId.isValid(input.motivoId) ? new Types.ObjectId(input.motivoId) : null
    await GarimpeiroProspect.updateOne(
        { companyId: new Types.ObjectId(state.companyId), chave: key, resultado: { $ne: "entregue" } },
        { $set: { nome: input.nome, site: input.site, resultado: "descartada", motivo: input.motivo, motivoId, detalhe: input.detalhe, runId: state.runId, em: new Date() } },
        { upsert: true },
    ).catch((error: unknown) => {
        if ((error as { code?: number }).code !== 11000) throw error
    })
    state.approved.delete(key)
    state.cleared.delete(key)
    const descarte = { motivo: input.motivo, motivoId: motivoId ? String(motivoId) : null, detalhe: input.detalhe }
    const updated = await GarimpeiroRun.updateOne({ _id: state.runId, "candidatas.nome": input.nome }, { $set: { "candidatas.$.descarte": descarte } })
    if (!updated.matchedCount) await appendCandidate(state.runId, { nome: input.nome, site: input.site, pontuacao: [], total: 0, minima: state.settings.pontuacaoMinima ?? 0, descarte, entregue: false })
}

/** Conta o uso de um motivo ativo da empresa; `false` = o id não é de um motivo ativo. */
export async function countReasonUse(state: GarimpeiroTurnState, motivoId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(motivoId)) return false
    const reason = await GarimpeiroReason.findOneAndUpdate({ _id: motivoId, companyId: new Types.ObjectId(state.companyId), arquivado: false, mescladoEm: null }, { $inc: { barradas: 1 } })
    return Boolean(reason)
}

/** Descarte por motivo de desqualificação: conta o motivo e registra o descarte com o `motivoId`. */
export async function discardByReason(state: GarimpeiroTurnState, input: { nome: string; site: string | null; motivoId: string; detalhe: string }): Promise<void> {
    await countReasonUse(state, input.motivoId)
    await recordDiscard(state, { ...input, motivo: "desqualificacao", detalhe: input.detalhe.slice(0, 300) })
}

/**
 * Relê os motivos ATIVOS agora (motivo criado, arquivado ou mesclado no meio do turno conta): mantém os exemplos dos já
 * conhecidos; os novos entram sem exemplos.
 */
export async function refreshTurnReasons(state: GarimpeiroTurnState): Promise<TurnReason[]> {
    const known = new Map(state.motivos.map((item) => [item.id, item]))
    const refs = await activeReasonRefs(state.companyId)
    state.motivos = refs.map((ref) => ({ ...ref, exemplos: known.get(ref.id)?.exemplos ?? [] }))
    return state.motivos
}
