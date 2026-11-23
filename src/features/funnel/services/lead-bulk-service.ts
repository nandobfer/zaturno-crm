import { dbConnect } from "@/lib/db"
import type { ILead } from "@/lib/db/models/Lead"
import { Quote } from "@/lib/db/models/Quote"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { companyAllChannel, companyBranchChannel, publishToChannels } from "@/lib/pusher/channels"
import { LEADS_BULK_EVENT } from "../constants"
import { LOST_STAGE, isKanbanColumn, labelOf, type FunnelBoardDto } from "../board"
import { assertStage, getFunnelBoard } from "./funnel-board-service"
import type { BulkLeadActionInput, LeadSelection } from "../schemas"
import type { BulkPreviewDto, BulkResultDto, BulkSkippedDto } from "../types"
import { leadDisplayNames } from "./lead-query"
import { applyAssignment, assertAssignee, moveScopedLead } from "./lead-service"
import { resolveSelection } from "./lead-table-query"

/**
 * Ações em lote da visão Lista. Cada lead passa pelas MESMAS regras da ação um a um
 * (`moveScopedLead`/`applyAssignment`: transição, permissão base, cotações, justificativa,
 * LeadEvent com caminho `lote` e AuditLog). Quem não pode mudar fica de fora com o motivo. No fim,
 * um único evento `leads-bulk-updated` por canal (em vez de um por lead).
 */

const BULK_PERMISSION = { atribuir: "funnel.assign_bulk", mover: "funnel.move_bulk", perder: "funnel.mark_lost_bulk" } as const

/** Motivos em pt-BR para o resumo ("Ver motivos"). */
const SKIP_REASON: Record<string, string> = {
    QUOTE_REQUIRED: "Sem cotação aberta: crie a cotação para converter.",
    QUOTE_CHOICE_REQUIRED: "Mais de uma cotação aberta: escolha a cotação aceita na ficha do lead.",
    QUOTE_ITEMS_CHOICE_REQUIRED: "Cotação com mais de um item: marque os itens aceitos na ficha do lead.",
    JUSTIFICATION_REQUIRED: "Este movimento exige justificativa.",
    LEAD_WITHOUT_CLIENT: "Lead sem cliente: vincule o cliente antes.",
}

function skipReason(error: unknown): string {
    if (error instanceof DomainError) return (error.code && SKIP_REASON[error.code]) || error.message
    return "Falha inesperada ao alterar este lead."
}

export async function previewBulkSelection(ctx: CompanyContext, selecao: LeadSelection): Promise<BulkPreviewDto> {
    await dbConnect()
    const { leads } = await resolveSelection(ctx, selecao)
    if (!leads.length) return { total: 0, comCotacaoAberta: 0 }
    const withQuote = await Quote.distinct("leadId", { companyId: ctx.companyId, leadId: { $in: leads.map((lead) => lead._id) }, status: "aberta" })
    return { total: leads.length, comCotacaoAberta: withQuote.length }
}

async function applyOne(ctx: CompanyContext, lead: ILead, input: BulkLeadActionInput, board: FunnelBoardDto): Promise<string | null> {
    if (input.acao === "atribuir") {
        const changed = await applyAssignment(ctx, lead, input.responsavelId, "lote", { publish: false })
        return changed ? null : "Já estava com este responsável."
    }
    const etapa = input.acao === "perder" ? LOST_STAGE : input.etapa
    if (lead.etapa === etapa) return `Já estava em ${labelOf(board, etapa)}.`
    await moveScopedLead(
        ctx,
        lead,
        input.acao === "perder"
            ? { etapa: "perdido", motivoPerda: input.motivoPerda, caminho: "lote" }
            : { etapa: input.etapa, justificativa: input.justificativa ?? null, cancelarCotacoes: input.cancelarCotacoes, caminho: "lote" },
        { publish: false, board },
    )
    return null
}

export async function runBulkLeadAction(ctx: CompanyContext, input: BulkLeadActionInput): Promise<BulkResultDto> {
    if (!ctx.can(BULK_PERMISSION[input.acao])) throw new DomainError(403, "Você não tem permissão para esta ação em lote", "FORBIDDEN")
    await dbConnect()
    if (input.acao === "atribuir") await assertAssignee(ctx, input.responsavelId)
    const board = await getFunnelBoard(ctx.companyId)
    if (input.acao === "mover") {
        const column = assertStage(board, input.etapa)
        if (!isKanbanColumn(board, input.etapa)) throw new DomainError(400, `Não é possível mover em lote para ${column.nome}.`, "INVALID_TRANSITION")
    }
    const { leads } = await resolveSelection(ctx, input.selecao)

    const skipped: Array<{ lead: ILead; motivo: string }> = []
    const touchedBranches = new Set<string>()
    let aplicados = 0
    for (const lead of leads) {
        try {
            const motivo = await applyOne(ctx, lead, input, board)
            if (motivo) skipped.push({ lead, motivo })
            else {
                aplicados += 1
                if (lead.filialId) touchedBranches.add(String(lead.filialId))
            }
        } catch (error) {
            skipped.push({ lead, motivo: skipReason(error) })
        }
    }

    if (aplicados > 0) {
        await publishToChannels(
            [companyAllChannel(ctx.companyId), ...[...touchedBranches].map((filialId) => companyBranchChannel(ctx.companyId, filialId))],
            LEADS_BULK_EVENT,
            { acao: input.acao, total: aplicados },
            ctx.companyId,
        )
    }
    const names = skipped.length ? await leadDisplayNames(ctx.companyId, skipped.map((item) => item.lead)) : new Map<string, string>()
    const ignorados: BulkSkippedDto[] = skipped.map(({ lead, motivo }) => ({ leadId: String(lead._id), nome: names.get(String(lead._id)) ?? "Lead", motivo }))
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ acao: input.acao, total: leads.length, aplicados, ignorados: ignorados.length }, "[funnel] Ação em lote executada")
    return { total: leads.length, aplicados, ignorados }
}
