import { Types } from "mongoose"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { dbConnect } from "@/lib/db"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { Quote } from "@/lib/db/models/Quote"
import { inTransaction } from "@/lib/db/transaction"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { isCompanyMember } from "@/features/users/services/company-members"
import type { LeadMoveInput, MoveLeadInput } from "../schemas"
import type { LeadCardDto } from "../types"
import { checkTransition } from "../utils/transitions"
import { justificationRequired } from "../utils/move-justification"
import { clampInterest } from "../utils/interest"
import { orderBetween, rebalance, topOrder } from "../utils/ordering"
import { findScopedLead, leadScopeFilter, publishLeadAssigned, publishLeadMoved, recordLeadEvent } from "./lead-access"
import { getLeadCard } from "./lead-query"
import { acceptQuote, applyQuoteRules, planQuoteRules, type QuoteRulesPlan } from "./lead-quote-rules"
import { runAfterResponse } from "@/lib/after-response"
import { SALE_STAGE, type FunnelBoardDto } from "../board"
import { assertStage, getFunnelBoard } from "./funnel-board-service"

/**
 * Mutações do funil. A CRIAÇÃO de lead fica em `lead-creation-service.ts` (único ponto que cria).
 * Toda troca de etapa/responsável grava LeadEvent + AuditLog e publica o evento de tempo real.
 */

async function orderFor(ctx: CompanyContext, lead: ILead, etapa: ILead["etapa"], input: Pick<MoveLeadInput, "antesDe" | "depoisDe">): Promise<number> {
    const neighborIds = [input.antesDe, input.depoisDe].filter((id): id is string => Boolean(id) && id !== String(lead._id))
    const neighbors = neighborIds.length
        ? await Lead.find({ companyId: ctx.companyId, etapa, _id: { $in: neighborIds } }).select("_id ordem").lean()
        : []
    const orderOf = (id?: string | null) => neighbors.find((item) => String(item._id) === id)?.ordem
    const below = orderOf(input.antesDe)
    const above = orderOf(input.depoisDe)
    if (below === undefined && above === undefined) {
        if (etapa === lead.etapa) return lead.ordem
        const top = await Lead.findOne({ companyId: ctx.companyId, etapa }).sort({ ordem: 1 }).select("ordem").lean()
        return topOrder(top?.ordem)
    }
    const between = orderBetween(above, below)
    if (between !== null) return between
    // Sem espaço numérico: rebalanceia a coluna e recalcula.
    const column = await Lead.find({ companyId: ctx.companyId, etapa }).sort({ ordem: 1, _id: 1 }).select("_id ordem").lean()
    const orders = rebalance(column.map((item) => ({ id: String(item._id) })))
    await Lead.bulkWrite([...orders].map(([id, ordem]) => ({ updateOne: { filter: { _id: new Types.ObjectId(id) }, update: { $set: { ordem } } } })))
    return orderBetween(orders.get(input.depoisDe ?? ""), orders.get(input.antesDe ?? "")) ?? 0
}

/**
 * Movimento manual fora da categorização automática exige justificativa, salvo para quem tem
 * `funnel.move_unjustified`. Devolve o texto a registrar (ou `null`).
 */
async function justificationFor(ctx: CompanyContext, lead: ILead, input: LeadMoveInput, board: FunnelBoardDto): Promise<string | null> {
    const text = input.justificativa?.trim() || null
    if (lead.etapa === input.etapa) return null
    const temCotacaoAberta = input.etapa === board.automacoes.primeiraCotacao ? Boolean(await Quote.exists({ companyId: ctx.companyId, leadId: lead._id, status: "aberta" })) : false
    const required = justificationRequired({ from: lead.etapa, to: input.etapa, respondeu: Boolean(lead.respondeuEm), temCotacaoAberta }, board)
    if (!required) return null
    if (!text && !ctx.can("funnel.move_unjustified")) {
        throw new DomainError(422, "Informe uma justificativa: este movimento foge da categorização automática do funil.", "JUSTIFICATION_REQUIRED")
    }
    return text
}

export async function moveLead(ctx: CompanyContext, leadId: string, input: MoveLeadInput): Promise<LeadCardDto> {
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId)
    await moveScopedLead(ctx, lead, input)
    return getLeadCard(ctx, leadId)
}

/**
 * Movimento de um lead já lido no escopo: transição, permissão, regras de cotação, justificativa,
 * ordem, LeadEvent e AuditLog. Usado pela rota de um lead e pelas ações em lote (`caminho: "lote"`,
 * `publish: false` — o lote publica um único evento no fim).
 */
export async function moveScopedLead(
    ctx: CompanyContext,
    lead: ILead,
    input: LeadMoveInput,
    /** `disqualify`: movimento feito pela desqualificação do Agente Garimpeiro (já com o motivo). */
    options: { publish?: boolean; board?: FunnelBoardDto; disqualify?: boolean } = {},
): Promise<ILead> {
    const leadId = String(lead._id)
    const board = options.board ?? (await getFunnelBoard(ctx.companyId))
    assertStage(board, input.etapa)
    if (!options.disqualify) await assertDisqualifyGuard(ctx, lead, input.etapa)
    const result = checkTransition({ from: lead.etapa, to: input.etapa, path: input.caminho, motivoPerda: input.motivoPerda }, board)
    if (!result.ok) throw new DomainError(422, result.message, result.code)
    const required = lead.etapa === input.etapa ? "funnel.move" : result.requires
    if (required && !ctx.can(required)) throw new DomainError(403, "Você não tem permissão para esta movimentação", "FORBIDDEN_TRANSITION")
    const quoteRules = await planQuoteRules(ctx, lead, input, board)
    const justificativa = await justificationFor(ctx, lead, input, board)

    const ordem = await orderFor(ctx, lead, input.etapa, input)
    const changedStage = lead.etapa !== input.etapa
    const now = new Date()
    const $set: Record<string, unknown> = { etapa: input.etapa, ordem }
    if (changedStage) {
        $set.ultimaMovimentacaoEm = now
        $set.motivoPerda = input.etapa === "perdido" ? input.motivoPerda!.trim() : null
    }
    // Etapa, cotação aceita e histórico juntos: não existe lead na Venda sem a aceitação gravada (ZC-95).
    const updated = await inTransaction(async (session) => {
        const moved = (await Lead.findOneAndUpdate(
            { _id: lead._id, companyId: ctx.companyId, etapa: lead.etapa },
            { $set, _auditContext: createAuditContext(ctx.auth.authId) },
            { returnDocument: "after", session },
        ).lean()) as ILead | null
        if (!moved) throw new DomainError(409, "O lead foi alterado por outra pessoa. Atualize e tente novamente.", "STALE_LEAD")
        if (changedStage) {
            const venda = await acceptQuote(ctx, quoteRules, now, session)
            await recordLeadEvent({ companyId: ctx.companyId, leadId: lead._id, tipo: result.eventType, de: lead.etapa, para: input.etapa, caminho: input.caminho, userId: ctx.auth.userId, justificativa, em: now, venda }, session)
        }
        return moved
    })

    if (changedStage) {
        await applyQuoteRules(ctx, lead, quoteRules, now)
        syncConversionPurchases(ctx.companyId, lead, quoteRules, input.etapa, now)
        await recordAudit({
            companyId: ctx.companyId,
            userId: ctx.auth.userId,
            authId: ctx.auth.authId,
            entidade: "Lead",
            entidadeId: leadId,
            acao: "MOVER",
            antes: { etapa: lead.etapa },
            depois: { etapa: input.etapa, caminho: input.caminho, ...(input.etapa === "perdido" ? { motivoPerda: input.motivoPerda } : {}), ...(justificativa ? { justificativa } : {}) },
        })
    }
    if (options.publish !== false) await publishLeadMoved(updated)
    return updated
}

/**
 * Lead do Agente Garimpeiro ainda não desqualificado entrando na coluna configurada em "Mover para a coluna…" pela
 * rota comum: exige o motivo (ZC-50). A tela intercepta antes e abre "Desqualificar"; leads não garimpados seguem
 * como sempre.
 */
async function assertDisqualifyGuard(ctx: CompanyContext, lead: ILead, etapa: string): Promise<void> {
    if (!lead.garimpagem || lead.garimpagem.desqualificacao || lead.etapa === etapa) return
    const { loadGarimpeiroSettings } = await import("@/features/garimpeiro/services/settings-store")
    const { desqualificacao } = await loadGarimpeiroSettings(ctx.companyId)
    if (desqualificacao.acao === "mover" && desqualificacao.coluna === etapa) {
        throw new DomainError(422, "Esta coluna é a de desqualificação do Agente Garimpeiro: use \"Desqualificar\" e informe o motivo.", "DISQUALIFY_REASON_REQUIRED")
    }
}

/**
 * Compras pela conversão (Agente Classificador): converter grava os itens da cotação
 * aceita; reabrir o convertido apaga. Depois da resposta: nunca atrasa nem derruba o movimento.
 */
function syncConversionPurchases(companyId: string, lead: ILead, plan: QuoteRulesPlan, to: string, now: Date) {
    if (plan.kind === "convert") {
        const quoteId = plan.acceptedId
        runAfterResponse("classificador-compra-conversao", async () => {
            const { recordConversionPurchases } = await import("@/features/classificador/services/purchase-store-service")
            await recordConversionPurchases(companyId, { leadId: lead._id, clientId: lead.clientId, quoteId, at: now })
        })
    } else if (lead.etapa === SALE_STAGE && to !== SALE_STAGE) {
        runAfterResponse("classificador-reabertura", async () => {
            const { removeConversionPurchases } = await import("@/features/classificador/services/purchase-store-service")
            await removeConversionPurchases(companyId, { leadId: lead._id, clientId: lead.clientId })
        })
    }
}

export async function assertAssignee(ctx: CompanyContext, responsavelId: string | null) {
    if (responsavelId && !(await isCompanyMember(ctx.companyId, responsavelId))) {
        throw new DomainError(400, "O responsável escolhido não tem acesso a esta empresa", "INVALID_ASSIGNEE")
    }
}

export async function applyAssignment(ctx: CompanyContext, lead: ILead, responsavelId: string | null, caminho: "card" | "lote" | "rodizio", options: { publish?: boolean } = {}) {
    const before = lead.responsavelId ? String(lead.responsavelId) : null
    if (before === responsavelId) return false
    await Lead.updateOne(
        { _id: lead._id, companyId: ctx.companyId },
        { $set: { responsavelId: responsavelId ? new Types.ObjectId(responsavelId) : null, ultimaAtribuicaoEm: new Date() }, _auditContext: createAuditContext(ctx.auth.authId) },
    )
    await recordLeadEvent({ companyId: ctx.companyId, leadId: lead._id, tipo: "responsavel", de: before, para: responsavelId, caminho, userId: ctx.auth.userId })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Lead", entidadeId: String(lead._id), acao: "ATRIBUIR", antes: { responsavelId: before }, depois: { responsavelId, caminho } })
    if (options.publish !== false) await publishLeadAssigned(lead, responsavelId)
    return true
}

export async function assignLead(ctx: CompanyContext, leadId: string, responsavelId: string | null): Promise<LeadCardDto> {
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId)
    await assertAssignee(ctx, responsavelId)
    await applyAssignment(ctx, lead, responsavelId, "card")
    return getLeadCard(ctx, leadId)
}

export async function assignBulk(ctx: CompanyContext, leadIds: string[], responsavelId: string): Promise<{ atribuidos: number }> {
    await dbConnect()
    await assertAssignee(ctx, responsavelId)
    const leads = (await Lead.find({ ...(await leadScopeFilter(ctx)), _id: { $in: leadIds.map((id) => new Types.ObjectId(id)) } }).lean()) as ILead[]
    if (leads.length !== new Set(leadIds).size) throw new DomainError(404, "Um ou mais leads não foram encontrados", "LEAD_NOT_FOUND")
    let atribuidos = 0
    for (const lead of leads) if (await applyAssignment(ctx, lead, responsavelId, "lote")) atribuidos += 1
    return { atribuidos }
}

/** Rodízio: leads em andamento (qualquer coluna antes da Venda) sem responsável. */
async function unassignedLeads(ctx: CompanyContext): Promise<ILead[]> {
    return (await Lead.find({ ...(await leadScopeFilter(ctx)), responsavelId: null, ...OPEN_LEAD_FILTER })
        .sort({ etapa: 1, ordem: 1 })
        .lean()) as ILead[]
}

/** Prévia do rodízio: quantos leads SEM responsável (no escopo) serão atribuídos. */
export async function roundRobinPreview(ctx: CompanyContext): Promise<{ total: number }> {
    await dbConnect()
    return { total: (await unassignedLeads(ctx)).length }
}

/** Rodízio manual: preenche só leads sem responsável; nunca troca um existente. */
export async function roundRobin(ctx: CompanyContext, vendedores: string[]): Promise<{ atribuidos: number }> {
    await dbConnect()
    const unique = [...new Set(vendedores)]
    for (const id of unique) await assertAssignee(ctx, id)
    const leads = await unassignedLeads(ctx)
    let atribuidos = 0
    for (const [index, lead] of leads.entries()) {
        const responsavelId = unique[index % unique.length]!
        // Condicional: se alguém atribuiu no meio do caminho, não sobrescreve.
        const res = await Lead.updateOne(
            { _id: lead._id, companyId: ctx.companyId, responsavelId: null },
            { $set: { responsavelId: new Types.ObjectId(responsavelId), ultimaAtribuicaoEm: new Date() }, _auditContext: createAuditContext(ctx.auth.authId) },
        )
        if (res.modifiedCount === 0) continue
        atribuidos += 1
        await recordLeadEvent({ companyId: ctx.companyId, leadId: lead._id, tipo: "responsavel", de: null, para: responsavelId, caminho: "rodizio", userId: ctx.auth.userId })
        await publishLeadAssigned(lead, responsavelId)
    }
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Lead", entidadeId: "rodizio", acao: "ATRIBUIR", depois: { vendedores: unique, atribuidos } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ atribuidos }, "[funnel] Rodízio executado")
    return { atribuidos }
}

export async function setInterest(ctx: CompanyContext, leadId: string, interesse: number): Promise<LeadCardDto> {
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId)
    const value = clampInterest(interesse)
    if (value !== lead.interesse) {
        await Lead.updateOne({ _id: lead._id, companyId: ctx.companyId }, { $set: { interesse: value }, _auditContext: createAuditContext(ctx.auth.authId) })
        await recordLeadEvent({ companyId: ctx.companyId, leadId: lead._id, tipo: "interesse", de: String(lead.interesse), para: String(value), caminho: "card", userId: ctx.auth.userId })
        await publishLeadMoved({ ...lead, interesse: value } as ILead)
    }
    return getLeadCard(ctx, leadId)
}
