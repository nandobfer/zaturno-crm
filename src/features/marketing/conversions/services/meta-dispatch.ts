import type { ClientSession, Types } from "mongoose"
import { MarketingMetaDispatch, type IMarketingMetaDispatch } from "@/lib/db/models/MarketingMetaDispatch"
import type { Impediment } from "../constants"
import type { DispatchState } from "../destinations/meta-whatsapp/constants"

/**
 * Envio lógico compartilhado pelas rotas Meta (ZC-100). Todo conector Meta (WhatsApp, sites, CRM) chama `beginDispatch`
 * na transação que registra a intenção de envio e `settleDispatch` com o resultado. Quem achar um envio aceito ou incerto
 * do mesmo resultado não envia.
 */

export interface DispatchRequest {
    companyId: Types.ObjectId
    conversionId: Types.ObjectId
    revisao: number
    deliveryId: Types.ObjectId
    canal: string
    token: string
    now: Date
}

export type DispatchStart = { ok: true } | { ok: false; impedimento: Impediment } | { ok: false; aguardar: true }

/** Decisão pura sobre o envio que já existe; `null` = livre para enviar. O que parou no meio espera a rotina marcá-lo como incerto. */
export function dispatchConflict(existing: Pick<IMarketingMetaDispatch, "situacao" | "revisao"> | null, revisao: number): Exclude<DispatchStart, { ok: true }> | null {
    if (!existing || existing.situacao === "livre") return null
    if (existing.situacao === "aceita") return { ok: false, impedimento: existing.revisao === revisao ? "ja_transmitido" : "revisao_transmitida" }
    if (existing.situacao === "incerta") return { ok: false, impedimento: "resultado_incerto" }
    return { ok: false, aguardar: true }
}

export async function beginDispatch({ companyId, conversionId, revisao, deliveryId, canal, token, now }: DispatchRequest, session?: ClientSession): Promise<DispatchStart> {
    const docs = (await MarketingMetaDispatch.find({ companyId, conversionIds: conversionId }, null, { session }).lean()) as IMarketingMetaDispatch[]
    const existing = docs[0] ?? null
    const conflict = dispatchConflict(existing, revisao)
    if (conflict) return conflict
    const state = { situacao: "transmitindo" as const, canal, deliveryId, revisao, token, iniciadaEm: now, saidaAte: null, concluidaEm: null }
    if (!existing) {
        await MarketingMetaDispatch.create([{ companyId, conversionIds: [conversionId], ...state }], { session })
        return { ok: true }
    }
    const taken = await MarketingMetaDispatch.updateOne({ _id: existing._id, companyId, situacao: "livre", token: existing.token }, { $set: state }, { session })
    return taken.matchedCount === 1 ? { ok: true } : { ok: false, aguardar: true }
}

/** Só quem iniciou conclui: o token muda a cada envio. `where` restringe ainda mais. Uma resposta tardia ainda corrige o que foi dado como incerto. */
export async function settleDispatch(companyId: Types.ObjectId, token: string, situacao: Exclude<DispatchState, "transmitindo">, now: Date, session?: ClientSession, where: object = {}): Promise<boolean> {
    const result = await MarketingMetaDispatch.updateOne({ companyId, token, situacao: { $in: ["transmitindo", "incerta"] }, ...where }, { $set: { situacao, concluidaEm: now } }, { session })
    return result.matchedCount === 1
}

/** Conferência humana de um resultado incerto. Vale só para a tentativa que a pessoa conferiu. */
export async function resolveUncertain(companyId: Types.ObjectId, deliveryId: Types.ObjectId, token: string, recebido: boolean, now: Date, session?: ClientSession): Promise<boolean> {
    const result = await MarketingMetaDispatch.updateOne({ companyId, deliveryId, token, situacao: "incerta" }, { $set: { situacao: recebido ? "aceita" : "livre", concluidaEm: now } }, { session })
    return result.matchedCount === 1
}

/** Do que mais impede ao que menos impede. */
const STRENGTH: Record<DispatchState, number> = { aceita: 3, incerta: 2, transmitindo: 1, livre: 0 }

/** Mescla: o envio de qualquer uma das ocorrências passa a valer para a que ficou. */
export async function mergeDispatches(companyId: Types.ObjectId, loser: Types.ObjectId, winner: Types.ObjectId, session?: ClientSession): Promise<void> {
    const docs = (await MarketingMetaDispatch.find({ companyId, conversionIds: { $in: [loser, winner] } }, null, { session }).lean()) as IMarketingMetaDispatch[]
    if (docs.length === 0) return
    const [kept, ...others] = [...docs].sort((a, b) => STRENGTH[b.situacao] - STRENGTH[a.situacao])
    // Os outros saem antes: cada ocorrência só pode estar em um envio (índice único).
    if (others.length > 0) await MarketingMetaDispatch.deleteMany({ companyId, _id: { $in: others.map((doc) => doc._id) } }, { session })
    const ids = new Map([...docs.flatMap((doc) => doc.conversionIds), loser, winner].map((id) => [String(id), id]))
    await MarketingMetaDispatch.updateOne({ _id: kept!._id, companyId }, { $set: { conversionIds: [...ids.values()] } }, { session })
}

export async function deleteDispatches(conversionIds: readonly Types.ObjectId[], session?: ClientSession): Promise<void> {
    await MarketingMetaDispatch.deleteMany({ conversionIds: { $in: [...conversionIds] } }, { session })
}
