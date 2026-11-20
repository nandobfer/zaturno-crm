import { dbConnect } from "@/lib/db"
import { Quote, type IQuote } from "@/lib/db/models/Quote"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import type { QuoteDto, QuoteRepriceDto } from "../types"
import { findScopedLead } from "./lead-access"
import { plannedOfferRefresh, type OfferRefreshChange } from "./quote-offers"
import { assertQuoteWritable, clientFilial, findOpenQuote, quoteDtos, quoteTotal } from "./quote-service"

/**
 * "Atualizar preços" (D3): os itens com oferta encerrada voltam ao preço de entrada vigente (outra
 * oferta ou tabela). A prévia mostra o antes e depois; aplicar grava, marca a cotação como alterada
 * (propostas ficam Desatualizadas) e audita. Itens de produto inativo só podem ser removidos.
 */

function toDto(quote: Pick<IQuote, "itens" | "total">, changes: OfferRefreshChange[], semPreco: QuoteRepriceDto["semPreco"]): QuoteRepriceDto {
    const byId = new Map(changes.map((change) => [String(change.item._id), change.novo]))
    return {
        alteracoes: changes.map((change) => ({ itemId: String(change.item._id), descricao: change.item.descricao, precoAnterior: change.item.precoUnitario, precoNovo: change.novo.precoUnitario, motivo: change.motivo })),
        semPreco,
        totalAnterior: quote.total,
        totalNovo: quoteTotal(quote.itens.map((item) => byId.get(String(item._id)) ?? item)),
    }
}

async function load(ctx: CompanyContext, leadId: string, quoteId: string) {
    const lead = await findScopedLead(ctx, leadId, "quotes.view")
    assertQuoteWritable(lead)
    const quote = await findOpenQuote(ctx, lead._id, quoteId)
    const filialId = await clientFilial(ctx.companyId, lead.clientId)
    return { lead, quote, filialId }
}

export async function quoteRepricePreview(ctx: CompanyContext, leadId: string, quoteId: string): Promise<QuoteRepriceDto> {
    await dbConnect()
    const { quote, filialId } = await load(ctx, leadId, quoteId)
    const { changes, semPreco } = await plannedOfferRefresh(ctx.companyId, filialId, quote)
    return toDto(quote, changes, semPreco)
}

export async function repriceQuote(ctx: CompanyContext, leadId: string, quoteId: string): Promise<QuoteDto> {
    await dbConnect()
    const { lead, quote, filialId } = await load(ctx, leadId, quoteId)
    const { changes, semPreco } = await plannedOfferRefresh(ctx.companyId, filialId, quote)
    if (changes.length === 0) {
        if (semPreco.length > 0) throw new DomainError(422, `Remova da cotação os produtos inativos: ${semPreco.map((item) => item.descricao).join(", ")}.`, "PRODUCT_INACTIVE")
        return (await quoteDtos(ctx.companyId, filialId, [quote]))[0]!
    }
    const byId = new Map(changes.map((change) => [String(change.item._id), change.novo]))
    const itens = quote.itens.map((item) => byId.get(String(item._id)) ?? item)
    const total = quoteTotal(itens)
    const updated = (await Quote.findOneAndUpdate(
        { _id: quote._id, companyId: ctx.companyId, status: "aberta" },
        { $set: { itens, total, itensAlteradosEm: new Date() }, _auditContext: createAuditContext(ctx.auth.authId) },
        { returnDocument: "after" },
    ).lean()) as IQuote | null
    if (!updated) throw new DomainError(409, "A cotação não está mais aberta. Atualize e tente novamente.", "QUOTE_CLOSED")
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Cotacao",
        entidadeId: quoteId,
        acao: "ATUALIZAR",
        antes: { total: quote.total, precos: changes.map((change) => ({ descricao: change.item.descricao, preco: change.item.precoUnitario, oferta: change.item.ofertaNome ?? null })) },
        depois: { total, origem: "oferta_encerrada", precos: changes.map((change) => ({ descricao: change.item.descricao, preco: change.novo.precoUnitario, oferta: change.novo.ofertaNome ?? null })) },
    })
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: lead.filialId ? String(lead.filialId) : null, event: "lead-updated", payload: { leadId } })
    return (await quoteDtos(ctx.companyId, filialId, [updated]))[0]!
}
