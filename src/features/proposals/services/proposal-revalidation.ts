import type { Types } from "mongoose"
import { Proposal, type IProposal } from "@/lib/db/models/Proposal"
import { Quote, type IQuote, type IQuoteItem } from "@/lib/db/models/Quote"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { floorOf, quoteTotal } from "@/features/funnel/services/quote-service"
import { activeProducts, bestQuotableOffers, quotePriceOf } from "@/features/funnel/services/quote-pricing"
import { quoteBranchId } from "@/features/funnel/services/quote-offers"
import { ALL_UFS } from "@/features/products/pricing"
import type { ProposalRevalidationDto } from "../types"

/**
 * Revalidação de preços da nova versão de uma proposta VENCIDA (RN-019, TEL-008): cada item cujo
 * preço congelado ficou abaixo do preço de entrada vigente (nova oferta ou tabela) volta a esse
 * piso. O vendedor vê o antes e depois e confirma; só então a cotação muda e a versão é gerada.
 * Itens sem mudança mantêm o que foi negociado.
 */

const round2 = (value: number) => Math.round(value * 100) / 100

export interface PlannedChange {
    item: IQuoteItem
    novo: IQuoteItem
    motivo: string
}

function reasonOf(item: IQuoteItem, ofertaAtual: Types.ObjectId | null): string {
    if (!item.offerId) return "Preço de tabela alterado"
    if (!ofertaAtual || String(ofertaAtual) !== String(item.offerId)) return "Oferta encerrada"
    return "Oferta alterada"
}

/** Itens que mudam de preço agora (sem gravar nada). */
export async function plannedPriceChanges(companyId: string, filialId: string | null, quote: Pick<IQuote, "itens" | "filialVenda">): Promise<PlannedChange[]> {
    const ids = quote.itens.map((item) => (item.productId ? String(item.productId) : null)).filter((id): id is string => Boolean(id))
    if (ids.length === 0) return []
    const products = await activeProducts(companyId, ids)
    const uf = quote.filialVenda?.uf ?? ALL_UFS
    const best = await bestQuotableOffers(companyId, quoteBranchId(quote, filialId), products, uf)
    const changes: PlannedChange[] = []
    for (const item of quote.itens) {
        const product = item.productId ? products.get(String(item.productId)) : undefined
        if (!product) continue
        const price = quotePriceOf(product, best, uf)
        if (!price) continue
        const { preco: piso, oferta } = price
        if (item.precoUnitario + 0.001 >= piso) continue
        changes.push({
            item,
            motivo: reasonOf(item, oferta?.id ?? null),
            novo: {
                ...item,
                offerId: oferta?.id ?? null,
                offerItemId: oferta?.itemId ?? null,
                ofertaNome: oferta?.nome ?? null,
                precoTabela: price.precoTabela,
                uf,
                pisoPreco: piso,
                precoUnitario: piso,
                subtotal: round2(piso * item.quantidade),
            },
        })
    }
    return changes
}

/** Versão mais recente da cotação está vencida (e ainda vigente): a nova versão revalida os preços. */
export async function latestIsExpired(companyId: string, quoteId: Types.ObjectId, now = new Date()): Promise<boolean> {
    const latest = (await Proposal.findOne({ companyId, quoteId }).sort({ versao: -1 }).select("validaAte canceladaEm").lean()) as Pick<IProposal, "validaAte" | "canceladaEm"> | null
    return Boolean(latest && !latest.canceladaEm && new Date(latest.validaAte).getTime() < now.getTime())
}

export function toRevalidationDto(quote: Pick<IQuote, "itens" | "total">, changes: PlannedChange[], revalidar: boolean): ProposalRevalidationDto {
    const byId = new Map(changes.map((change) => [String(change.item._id), change.novo]))
    const itens = quote.itens.map((item) => byId.get(String(item._id)) ?? item)
    return {
        revalidar,
        alteracoes: changes.map((change) => ({ itemId: String(change.item._id), descricao: change.item.descricao, precoAnterior: change.item.precoUnitario, precoNovo: change.novo.precoUnitario, motivo: change.motivo })),
        totalAnterior: quote.total,
        totalNovo: revalidar ? quoteTotal(itens) : quote.total,
    }
}

/**
 * Aplica a revalidação confirmada: grava os novos preços na cotação aberta (piso, oferta e tabela
 * vigentes) e audita. Devolve a cotação atualizada.
 */
export async function applyPriceChanges(ctx: CompanyContext, quote: IQuote, changes: PlannedChange[]): Promise<IQuote> {
    const byId = new Map(changes.map((change) => [String(change.item._id), change.novo]))
    const itens = quote.itens.map((item) => ({ ...(byId.get(String(item._id)) ?? item), pisoPreco: floorOf(byId.get(String(item._id)) ?? item) }))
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
        entidadeId: String(quote._id),
        acao: "ATUALIZAR",
        antes: { total: quote.total, precos: changes.map((change) => ({ descricao: change.item.descricao, preco: change.item.precoUnitario })) },
        depois: { total, origem: "revalidacao", precos: changes.map((change) => ({ descricao: change.item.descricao, preco: change.novo.precoUnitario, motivo: change.motivo })) },
    })
    return updated
}
