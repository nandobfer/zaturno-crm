import { Types } from "mongoose"
import { z } from "zod"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { GarimpeiroReason, type IGarimpeiroReason } from "@/lib/db/models/GarimpeiroReason"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { runAfterResponse } from "@/lib/after-response"
import { loggerFor } from "@/lib/logger"
import { LOST_STAGE } from "@/features/funnel/board"
import { findScopedLead, publishLeadMoved, recordLeadEvent } from "@/features/funnel/services/lead-access"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { getLeadCard } from "@/features/funnel/services/lead-query"
import type { LeadCardDto } from "@/features/funnel/types"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { GARIMPEIRO_REASON_AUDIT_ENTITY, GARIMPEIRO_REASONS_EVENT, REASON_TEXT_MAX, type DisqualifyAction } from "../constants"
import type { GarimpeiroDisqualifiedDto, GarimpeiroDisqualifyOptionsDto } from "../types"
import { reasonTextRegex } from "../utils/reason-text"
import { publishGarimpeiroEvent } from "./events"
import { listActiveReasonsForFunnel, refineReason } from "./reason-service"
import { assertCanView, isTargetColumnValid } from "./settings-service"
import { loadGarimpeiroSettings } from "./settings-store"

/**
 * Desqualificar um lead trazido pelo Agente Garimpeiro (ZC-50): exige um motivo (existente ou novo), aplica a ação
 * configurada na empresa (Perdido, Mover para a coluna ou Manter), grava o vínculo no lead e no cliente (o motivo barra
 * empresas parecidas nas próximas execuções) e conta o motivo. O motivo novo é gravado NA HORA com o texto da pessoa;
 * a redação e a deduplicação vêm depois da resposta.
 */

export const disqualifySchema = z.union([
    z.object({ motivoId: z.string().regex(/^[a-f0-9]{24}$/i, "Escolha um motivo") }),
    z.object({ texto: z.string().trim().min(3, "Descreva o motivo (ao menos 3 caracteres)").max(REASON_TEXT_MAX, `Até ${REASON_TEXT_MAX} caracteres`) }),
])
export type DisqualifyInput = z.infer<typeof disqualifySchema>

const PERMISSION: Record<DisqualifyAction, "funnel.mark_lost" | "funnel.move"> = { perdido: "funnel.mark_lost", mover: "funnel.move", manter: "funnel.move" }

export interface DisqualifyResult {
    lead: LeadCardDto
    acao: DisqualifyAction
    /** A coluna de "Mover" não existe mais: valeu como "Manter". */
    aviso: string | null
}

type ResolvedReason = { reason: IGarimpeiroReason; created: false } | { reason: null; texto: string; created: true }

async function resolveReason(ctx: CompanyContext, input: DisqualifyInput): Promise<ResolvedReason> {
    const companyId = new Types.ObjectId(ctx.companyId)
    if ("motivoId" in input) {
        const reason = (await GarimpeiroReason.findOne({ _id: input.motivoId, companyId, arquivado: false, mescladoEm: null }).lean()) as IGarimpeiroReason | null
        if (!reason) throw new DomainError(404, "Motivo não encontrado ou arquivado", "REASON_NOT_FOUND")
        return { reason, created: false }
    }
    const existing = (await GarimpeiroReason.findOne({ companyId, arquivado: false, mescladoEm: null, texto: reasonTextRegex(input.texto) }).lean()) as IGarimpeiroReason | null
    if (existing) return { reason: existing, created: false }
    return { reason: null, texto: input.texto, created: true }
}

/** Grava o motivo novo (texto da pessoa) — só depois de a ação no funil ter dado certo. */
async function createReason(ctx: CompanyContext, texto: string): Promise<IGarimpeiroReason> {
    const created = await GarimpeiroReason.create({ companyId: new Types.ObjectId(ctx.companyId), texto, origem: "pessoa", autorId: ctx.auth.userId, criadoEm: new Date() })
    return created.toObject() as IGarimpeiroReason
}

/** Ação efetiva: "Mover" com a coluna que sumiu (ou deixou de ser de andamento) vale como "Manter". */
async function effectiveAction(companyId: string): Promise<{ acao: DisqualifyAction; coluna: string | null; aviso: string | null }> {
    const settings = await loadGarimpeiroSettings(companyId)
    const { acao, coluna } = settings.desqualificacao
    if (acao !== "mover") return { acao, coluna: null, aviso: null }
    const board = await getFunnelBoard(companyId)
    if (isTargetColumnValid(board, coluna)) return { acao, coluna, aviso: null }
    return { acao: "manter", coluna: null, aviso: "A coluna configurada em \"Mover\" não existe mais: o lead ficou na coluna atual." }
}

export async function disqualifyLead(ctx: CompanyContext, leadId: string, input: DisqualifyInput): Promise<DisqualifyResult> {
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId)
    if (!lead.garimpagem) throw new DomainError(422, "Só leads trazidos pelo Agente Garimpeiro podem ser desqualificados", "LEAD_NOT_GARIMPADO")
    if (lead.garimpagem.desqualificacao) throw new DomainError(409, "Este lead já foi desqualificado", "LEAD_ALREADY_DISQUALIFIED")
    const { acao, coluna, aviso } = await effectiveAction(ctx.companyId)
    if (!ctx.can(PERMISSION[acao])) throw new DomainError(403, "Você não tem permissão para esta desqualificação", "FORBIDDEN_TRANSITION")
    const resolved = await resolveReason(ctx, input)
    const texto = resolved.reason ? resolved.reason.texto : resolved.texto
    const created = resolved.created
    const { moveScopedLead } = await import("@/features/funnel/services/lead-service")
    let current: ILead = lead
    // A ação vem antes do motivo novo: transição recusada não deixa motivo órfão barrando empresas.
    if (acao === "perdido" && lead.etapa !== LOST_STAGE) current = await moveScopedLead(ctx, lead, { etapa: LOST_STAGE, caminho: "card", motivoPerda: texto.slice(0, 300) }, { publish: false, disqualify: true })
    else if (acao === "mover" && coluna && lead.etapa !== coluna) current = await moveScopedLead(ctx, lead, { etapa: coluna, caminho: "card", justificativa: texto }, { publish: false, disqualify: true })

    const reason = resolved.reason ?? (await createReason(ctx, texto))
    const now = new Date()
    const desqualificacao = { motivoId: reason._id, texto: reason.texto, acao, por: ctx.auth.userId, em: now }
    const updated = (await Lead.findOneAndUpdate(
        { _id: lead._id, companyId: ctx.companyId, "garimpagem.desqualificacao": null },
        { $set: { "garimpagem.desqualificacao": desqualificacao } },
        { returnDocument: "after" },
    ).lean()) as ILead | null
    if (!updated) {
        if (created) await GarimpeiroReason.deleteOne({ _id: reason._id, barradas: 0 })
        throw new DomainError(409, "Este lead já foi desqualificado", "LEAD_ALREADY_DISQUALIFIED")
    }
    if (created) await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: GARIMPEIRO_REASON_AUDIT_ENTITY, entidadeId: String(reason._id), acao: "CRIAR", depois: { texto, origem: "pessoa" } })
    if (lead.clientId) await Client.updateOne({ _id: lead.clientId, companyId: ctx.companyId, garimpagem: { $ne: null } }, { $set: { "garimpagem.barrada": { motivoId: reason._id, em: now, por: ctx.auth.userId } } })
    await GarimpeiroReason.updateOne({ _id: reason._id }, { $inc: { barradas: 1 } })
    await recordLeadEvent({ companyId: ctx.companyId, leadId: lead._id, tipo: "desqualificacao", de: lead.etapa, para: current.etapa, caminho: "card", userId: ctx.auth.userId, justificativa: reason.texto })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Lead", entidadeId: leadId, acao: "ATUALIZAR", antes: { etapa: lead.etapa }, depois: { desqualificacao: { motivo: reason.texto, motivoId: String(reason._id), acao }, etapa: current.etapa } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId, module: "garimpeiro" }).info({ leadId, acao, motivoId: String(reason._id) }, "[garimpeiro] Lead desqualificado")
    await publishLeadMoved(updated)
    await publishGarimpeiroEvent(ctx.companyId, GARIMPEIRO_REASONS_EVENT, {})
    if (created) {
        const companyId = ctx.companyId
        runAfterResponse("garimpeiro-motivo", () => refineReason(companyId, String(reason._id)).then(() => undefined))
    }
    return { lead: await getLeadCard(ctx, leadId), acao, aviso }
}

/** Opções do diálogo "Desqualificar" no funil: a ação efetiva e os motivos ativos. */
export async function getDisqualifyOptions(ctx: CompanyContext): Promise<GarimpeiroDisqualifyOptionsDto> {
    await dbConnect()
    const { acao, coluna, aviso } = await effectiveAction(ctx.companyId)
    const motivos = await listActiveReasonsForFunnel(ctx)
    return { acao, coluna, aviso, motivos: motivos.map((item) => ({ id: item.id, texto: item.texto, barradas: item.barradas })) }
}

/** Teto da lista de desqualificados na tela (os mais recentes); o total vem junto para a tela avisar o corte. */
export const DISQUALIFIED_LIST_MAX = 300

/** Leads desqualificados da empresa (sub-aba Desqualificação), do mais recente, no escopo de filial de `garimpeiro.view`. */
export async function listDisqualified(ctx: CompanyContext): Promise<{ items: GarimpeiroDisqualifiedDto[]; total: number }> {
    assertCanView(ctx)
    await dbConnect()
    const where = { ...(await ctx.scopedFilter("garimpeiro.view", { filial: "filialId" })), "garimpagem.desqualificacao.em": { $type: "date" } }
    const [rows, total] = await Promise.all([
        Lead.find(where).sort({ "garimpagem.desqualificacao.em": -1 }).limit(DISQUALIFIED_LIST_MAX).select("_id clientId garimpagem").lean() as Promise<Array<Pick<ILead, "_id" | "clientId" | "garimpagem">>>,
        Lead.countDocuments(where),
    ])
    const clientIds = rows.map((row) => row.clientId).filter((id): id is Types.ObjectId => Boolean(id))
    const clients = (await Client.find({ companyId: ctx.companyId, _id: { $in: clientIds } }).select("razaoSocial nomeFantasia").lean()) as Array<{ _id: Types.ObjectId; razaoSocial: string; nomeFantasia?: string | null }>
    const names = new Map(clients.map((row) => [String(row._id), row.nomeFantasia || row.razaoSocial]))
    const people = await userDisplayNames(rows.map((row) => row.garimpagem?.desqualificacao?.por).filter((id): id is string => Boolean(id) && Types.ObjectId.isValid(id!)))
    const items = rows.map((row) => {
        const item = row.garimpagem!.desqualificacao!
        return {
            leadId: String(row._id),
            clientId: row.clientId ? String(row.clientId) : null,
            cliente: row.clientId ? (names.get(String(row.clientId)) ?? "Cliente removido") : "Sem cliente",
            motivo: item.texto,
            motivoId: String(item.motivoId),
            acao: item.acao,
            por: people.get(item.por) ?? null,
            em: new Date(item.em).toISOString(),
        }
    })
    return { items, total }
}
