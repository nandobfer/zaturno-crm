import { Types } from "mongoose"
import { Proposal } from "@/lib/db/models/Proposal"
import { Quote, type IQuote, type QuoteCancelOrigin } from "@/lib/db/models/Quote"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"

/**
 * Cancelamento de cotações (RN-012): por qualquer caminho — manual, outra cotação escolhida na
 * conversão (RN-009) ou volta do lead para Prospecção/Lead (RN-011) — a cotação ABERTA passa a
 * Cancelada e TODAS as propostas ligadas a ela também (não podem mais ser enviadas). Só mexe em
 * cotações abertas da empresa e do lead informados; a auditoria registra cada cotação.
 */

export interface CancelQuotesInput {
    leadId: Types.ObjectId
    /** Sem lista: todas as abertas do lead. */
    quoteIds?: Types.ObjectId[]
    /** Cotação que NÃO é cancelada (a aceita na conversão). */
    exceptId?: Types.ObjectId
    origem: QuoteCancelOrigin
    /** `volta_etapa`: etapa para a qual o lead voltou (texto do histórico do cliente). */
    etapa?: string
}

export interface CancelQuotesResult {
    cotacoes: number
    propostas: number
}

export async function cancelOpenQuotes(ctx: CompanyContext, input: CancelQuotesInput, now = new Date()): Promise<CancelQuotesResult> {
    const filter: Record<string, unknown> = { companyId: ctx.companyId, leadId: input.leadId, status: "aberta" }
    if (input.quoteIds) filter._id = { $in: input.quoteIds }
    if (input.exceptId) filter._id = { ...(filter._id as object | undefined), $ne: input.exceptId }
    const open = (await Quote.find(filter).select("_id total").lean()) as Pick<IQuote, "_id" | "total">[]
    if (open.length === 0) return { cotacoes: 0, propostas: 0 }

    const ids = open.map((quote) => quote._id)
    await Quote.updateMany(
        { companyId: ctx.companyId, _id: { $in: ids }, status: "aberta" },
        {
            $set: {
                status: "cancelada",
                canceladaEm: now,
                cancelamentoOrigem: input.origem,
                canceladaPor: { userId: Types.ObjectId.isValid(ctx.auth.userId) ? new Types.ObjectId(ctx.auth.userId) : null, nome: ctx.auth.user.nome || null },
                canceladaEtapa: input.etapa ?? null,
            },
            _auditContext: createAuditContext(ctx.auth.authId),
        },
    )
    const proposals = await Proposal.updateMany({ companyId: ctx.companyId, quoteId: { $in: ids }, canceladaEm: null }, { $set: { canceladaEm: now } })

    for (const quote of open) {
        await recordAudit({
            companyId: ctx.companyId,
            userId: ctx.auth.userId,
            authId: ctx.auth.authId,
            entidade: "Cotacao",
            entidadeId: String(quote._id),
            acao: "CANCELAR",
            antes: { status: "aberta", total: quote.total },
            depois: { status: "cancelada", origem: input.origem },
        })
    }
    const result = { cotacoes: open.length, propostas: proposals.modifiedCount ?? 0 }
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ leadId: String(input.leadId), origem: input.origem, ...result }, "[quotes] Cotações canceladas")
    return result
}
