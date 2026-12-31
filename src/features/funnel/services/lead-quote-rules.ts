import { Types, type ClientSession } from "mongoose"
import type { ILead } from "@/lib/db/models/Lead"
import type { ILeadEventSale } from "@/lib/db/models/LeadEvent"
import { Proposal, type IProposal } from "@/lib/db/models/Proposal"
import { Quote, type IQuote, type IQuoteItem } from "@/lib/db/models/Quote"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { DEFAULT_FUNNEL_BOARD, LOST_STAGE, SALE_STAGE, cancelsQuotesOnMove, labelOf, type FunnelBoardDto } from "../board"
import type { LeadMoveInput } from "../schemas"
import { CONVERSION_CURRENCY } from "@/features/marketing/conversions/constants"
import { cancelOpenQuotes } from "./quote-lifecycle"
import { claimClientOnSale } from "@/features/clients/services/client-owner-sale"
import { quoteTotal } from "./quote-service"

/**
 * Regras das cotações no movimento do lead:
 * - Converter (RN-009, RN-010): exige cotação aberta; o vendedor escolhe a ACEITA (com uma só, ela
 *   vale sozinha). Com mais de um item, o vendedor marca os que o cliente levou: os demais ficam
 *   `aceito: false` e o `total` da aceita passa a ser só dos aceitos (base de todo valor convertido).
 *   A escolhida passa a Aceita; as demais abertas são canceladas, com as propostas
 *   ligadas. A proposta vigente da cotação aceita fica Aprovada (origem funil), salvo se já tiver
 *   resultado (RN-040). Cliente sem dono passa ao responsável do lead ("Fechou a venda", issue #86).
 * - Marcar como Perdido (RN-040): as propostas vigentes que aguardam o cliente ficam Reprovadas com
 *   o motivo da perda (origem funil); resultado já registrado não muda.
 * - Voltar para uma coluna com "Cancela cotações abertas ao voltar para cá" (RN-011; de fábrica, Prospecção
 *   e Lead): com cotações abertas, exige a confirmação `cancelarCotacoes`; confirmada, as cotações
 *   abertas e as propostas ligadas são canceladas.
 * `planQuoteRules` valida ANTES de mover (nada muda se falhar); `acceptQuote` grava a aceitação na mesma
 * transação do movimento; `applyQuoteRules` aplica o restante DEPOIS.
 */

/** Itens usados no cálculo do plano. */
type QuoteComposition = Pick<IQuoteItem, "_id" | "quantidade" | "precoUnitario" | "subtotal">[]

/**
 * Só casa com a cotação que ainda tem exatamente esses itens, quantidades e preços: total e data podem coincidir entre
 * edições. Compara linha a linha, pela posição: cotação antiga pode repetir a mesma linha.
 */
function sameComposition(itens: QuoteComposition): Record<string, unknown> {
    const lines = itens.flatMap(({ _id, quantidade, precoUnitario, subtotal }, index) => Object.entries({ _id, quantidade, precoUnitario, subtotal }).map(([key, value]) => [`itens.${index}.${key}`, value]))
    return { itens: { $size: itens.length }, ...Object.fromEntries(lines) }
}

/** `recusados`: itens da aceita que o cliente não levou; `total`: soma dos aceitos (`null` = todos aceitos, total intacto). */
export type QuoteRulesPlan =
    | { kind: "none" }
    | { kind: "convert"; acceptedId: Types.ObjectId; composicao: QuoteComposition; recusados: Pick<IQuoteItem, "_id" | "descricao">[]; total: number | null }
    | { kind: "back"; etapa?: string }
    | { kind: "lost"; motivo: string }

/**
 * Itens aceitos (RN-009): cotação com alternativas exige a marcação explícita — sem ela, o valor
 * convertido somaria opções que o cliente não levou. Cotação de um item vale inteira.
 */
function acceptedItemsPlan(quote: Pick<IQuote, "itens">, itensAceitos: readonly string[] | null | undefined): { recusados: Pick<IQuoteItem, "_id" | "descricao">[]; total: number | null } {
    const itens = quote.itens ?? []
    if (!itensAceitos) {
        if (itens.length > 1) throw new DomainError(409, "Marque os itens que o cliente aceitou.", "QUOTE_ITEMS_CHOICE_REQUIRED", { itens: itens.length })
        return { recusados: [], total: null }
    }
    const ids = new Set(itens.map((item) => String(item._id)))
    if (itensAceitos.some((id) => !ids.has(id))) throw new DomainError(422, "Os itens da cotação mudaram. Atualize e tente novamente.", "QUOTE_ITEM_NOT_FOUND")
    const aceitos = new Set(itensAceitos)
    const recusados = itens.filter((item) => !aceitos.has(String(item._id)))
    if (recusados.length === 0) return { recusados: [], total: null }
    return { recusados: recusados.map((item) => ({ _id: item._id, descricao: item.descricao })), total: quoteTotal(itens.filter((item) => aceitos.has(String(item._id)))) }
}

export async function planQuoteRules(ctx: CompanyContext, lead: ILead, input: LeadMoveInput, board: FunnelBoardDto = DEFAULT_FUNNEL_BOARD): Promise<QuoteRulesPlan> {
    if (lead.etapa === input.etapa) return { kind: "none" }

    if (input.etapa === SALE_STAGE) {
        const open = (await Quote.find({ companyId: ctx.companyId, leadId: lead._id, status: "aberta" }).select("_id itens._id itens.descricao itens.quantidade itens.precoUnitario itens.subtotal").lean()) as Pick<IQuote, "_id" | "itens">[]
        if (open.length === 0) throw new DomainError(422, "Crie uma cotação antes de converter o lead.", "QUOTE_REQUIRED")
        const chosen = input.cotacaoAceitaId ?? (open.length === 1 ? String(open[0]._id) : null)
        if (!chosen) throw new DomainError(409, "Escolha a cotação que o cliente aceitou.", "QUOTE_CHOICE_REQUIRED", { cotacoesAbertas: open.length })
        const accepted = open.find((quote) => String(quote._id) === chosen)
        if (!accepted) throw new DomainError(422, "A cotação escolhida não está mais aberta. Atualize e tente novamente.", "QUOTE_NOT_OPEN")
        return { kind: "convert", acceptedId: accepted._id, composicao: accepted.itens ?? [], ...acceptedItemsPlan(accepted, input.itensAceitos) }
    }

    if (input.etapa === LOST_STAGE) return { kind: "lost", motivo: input.motivoPerda?.trim() ?? "" }

    if (cancelsQuotesOnMove(board, lead.etapa, input.etapa)) {
        const count = await Quote.countDocuments({ companyId: ctx.companyId, leadId: lead._id, status: "aberta" })
        if (count === 0) return { kind: "none" }
        if (!input.cancelarCotacoes) {
            const noun = count === 1 ? "1 cotação aberta será cancelada" : `${count} cotações abertas serão canceladas`
            throw new DomainError(409, `Mover para ${labelOf(board, input.etapa)}? ${noun}, com as propostas ligadas.`, "OPEN_QUOTES_WILL_BE_CANCELLED", { cotacoesAbertas: count })
        }
        return { kind: "back", etapa: input.etapa }
    }
    return { kind: "none" }
}

/** Aceita a cotação escolhida. Se ela deixou de estar aberta ou mudou desde o plano, lança e o movimento inteiro é desfeito. */
export async function acceptQuote(ctx: CompanyContext, plan: QuoteRulesPlan, now: Date, session?: ClientSession): Promise<ILeadEventSale | null> {
    if (plan.kind !== "convert") return null
    const partial = plan.total !== null
    const accepted = (await Quote.findOneAndUpdate(
        { _id: plan.acceptedId, companyId: ctx.companyId, status: "aberta", ...sameComposition(plan.composicao) },
        {
            $set: { status: "aceita", aceitaEm: now, ...(partial ? { total: plan.total, "itens.$[recusado].aceito": false } : {}) },
            _auditContext: createAuditContext(ctx.auth.authId),
        },
        { returnDocument: "after", session, ...(partial ? { arrayFilters: [{ "recusado._id": { $in: plan.recusados.map((item) => item._id) } }] } : {}) },
    ).lean()) as IQuote | null
    if (!accepted) {
        const open = await Quote.countDocuments({ _id: plan.acceptedId, companyId: ctx.companyId, status: "aberta" }, { session })
        if (open > 0) throw new DomainError(409, "A cotação foi alterada por outra pessoa. Atualize e tente novamente.", "STALE_QUOTE")
        throw new DomainError(422, "A cotação escolhida não está mais aberta. Atualize e tente novamente.", "QUOTE_NOT_OPEN")
    }
    return { quoteId: accepted._id, valor: accepted.total, moeda: accepted.moeda ?? CONVERSION_CURRENCY }
}

export async function applyQuoteRules(ctx: CompanyContext, lead: ILead, plan: QuoteRulesPlan, now = new Date()): Promise<void> {
    if (plan.kind === "back") {
        await cancelOpenQuotes(ctx, { leadId: lead._id, origem: "volta_etapa", etapa: plan.etapa }, now)
        return
    }
    if (plan.kind === "lost") {
        await resultFromFunnel(ctx, lead, {}, { situacao: "reprovada", motivo: plan.motivo || null }, now)
        return
    }
    if (plan.kind !== "convert") return

    const partial = plan.total !== null
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Cotacao",
        entidadeId: String(plan.acceptedId),
        acao: "ATUALIZAR",
        antes: { status: "aberta" },
        depois: partial ? { status: "aceita", total: plan.total, itensNaoAceitos: plan.recusados.map((item) => item.descricao) } : { status: "aceita" },
    })
    await cancelOpenQuotes(ctx, { leadId: lead._id, exceptId: plan.acceptedId, origem: "conversao" }, now)

    await resultFromFunnel(ctx, lead, { quoteId: plan.acceptedId }, { situacao: "aprovada", motivo: null }, now)
    // Fechou a venda (issue #86): cliente sem dono passa ao responsável do lead.
    await claimClientOnSale(ctx, { clientId: lead.clientId, responsavelId: lead.responsavelId })
}

/**
 * Resultado pelo funil (RN-040): só nas versões vigentes (não substituídas nem canceladas) que
 * aguardam o cliente; nunca muda resultado já registrado. Cada proposta é auditada.
 */
async function resultFromFunnel(ctx: CompanyContext, lead: ILead, where: { quoteId?: Types.ObjectId }, resposta: { situacao: "aprovada" | "reprovada"; motivo: string | null }, now: Date) {
    const filter: Record<string, unknown> = {
        companyId: ctx.companyId,
        leadId: lead._id,
        substituidaEm: null,
        canceladaEm: null,
        $or: [{ "resposta.situacao": "sem_resposta" }, { "resposta.situacao": null }, { resposta: null }],
    }
    if (where.quoteId) filter.quoteId = where.quoteId
    const targets = (await Proposal.find(filter).select("_id numero versao").lean()) as Array<Pick<IProposal, "_id" | "numero" | "versao">>
    for (const proposal of targets) {
        const result = await Proposal.updateOne(
            { _id: proposal._id, companyId: ctx.companyId, $or: filter.$or as object[] },
            { $set: { resposta: { situacao: resposta.situacao, origem: "funil", motivo: resposta.motivo, em: now, userId: new Types.ObjectId(ctx.auth.userId), userNome: ctx.auth.user.nome ?? null } } },
        )
        if (!result.modifiedCount) continue
        await recordAudit({
            companyId: ctx.companyId,
            userId: ctx.auth.userId,
            authId: ctx.auth.authId,
            entidade: "Proposta",
            entidadeId: String(proposal._id),
            acao: "RESPONDER",
            antes: { resultado: "Aguardando cliente" },
            depois: { resultado: resposta.situacao === "aprovada" ? "Aprovada" : "Reprovada", motivo: resposta.motivo, origem: "funil", numero: proposal.numero, versao: proposal.versao },
        })
    }
}
