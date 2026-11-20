import { ALL_UFS } from "@/features/products/pricing"
import { Types } from "mongoose"
import { Offer, type IOffer } from "@/lib/db/models/Offer"
import type { IQuote, IQuoteItem } from "@/lib/db/models/Quote"
import { DomainError } from "@/lib/auth/company-route"
import { offerWindowIssue, offerWindowMessage, offerWindowOf, type OfferWindow, type OfferWindowItem } from "../utils/offer-window"
import { activeProducts, bestQuotableOffers, quotePriceOf } from "./quote-pricing"

/**
 * Ofertas dos itens de uma cotação AGORA (D3): a cotação e a proposta só valem até o fim da oferta
 * mais próxima. Oferta encerrada = inativa, com fim no passado, removida, sem o produto ou fora da
 * filial da venda da cotação (a mesma que a precificou). Itens sem oferta (preço de tabela) não
 * limitam o prazo.
 */

type OfferRow = Pick<IOffer, "_id" | "nome" | "ativa" | "vigencia" | "filiais" | "itens">

const round2 = (value: number) => Math.round(value * 100) / 100

function endedFor(offer: OfferRow | undefined, item: Pick<IQuoteItem, "offerItemId" | "productId">, filialId: string | null, now: Date): boolean {
    if (!offer || !offer.ativa) return true
    if (offer.vigencia?.fim && new Date(offer.vigencia.fim).getTime() < now.getTime()) return true
    if (offer.filiais !== "todas" && !(filialId && offer.filiais.some((id) => String(id) === filialId))) return true
    const stillListed = (offer.itens ?? []).some((row) => (item.offerItemId ? String(row._id) === String(item.offerItemId) : String(row.productId) === String(item.productId)))
    return !stillListed
}

/**
 * Cotação para as checagens de oferta. `filialVenda` é obrigatória no tipo (pode ser `null` em
 * cotações antigas): uma consulta que não a traga não compila, em vez de cair em silêncio na filial
 * do cliente e dar uma oferta válida como encerrada.
 */
export type QuoteForOffers = Pick<IQuote, "itens" | "filialVenda">

/**
 * Filial que vale para as ofertas da cotação: a filial da venda gravada nela (ADR 0004), a mesma
 * que a precificou. `fallbackFilialId` (a do cliente) só vale para cotações antigas, sem ela.
 */
export const quoteBranchId = (quote: Pick<QuoteForOffers, "filialVenda">, fallbackFilialId: string | null) =>
    quote.filialVenda ? String(quote.filialVenda.filialId) : fallbackFilialId

/** Situação das ofertas de cada item da cotação (pela filial da venda dela). */
export async function quoteOfferItems(companyId: string, fallbackFilialId: string | null, quote: QuoteForOffers, now = new Date()): Promise<OfferWindowItem[]> {
    const branchId = quoteBranchId(quote, fallbackFilialId)
    const withOffer = quote.itens.filter((item) => item.offerId)
    if (withOffer.length === 0) return []
    const ids = [...new Set(withOffer.map((item) => String(item.offerId)))].filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id))
    const offers = (await Offer.find({ companyId, _id: { $in: ids } }).select("_id nome ativa vigencia filiais itens").lean()) as OfferRow[]
    const byId = new Map(offers.map((offer) => [String(offer._id), offer]))
    return withOffer.map((item) => {
        const offer = byId.get(String(item.offerId))
        return {
            itemId: String(item._id),
            descricao: item.descricao,
            ofertaNome: item.ofertaNome ?? offer?.nome ?? "Oferta",
            fim: offer?.vigencia?.fim ? new Date(offer.vigencia.fim) : null,
            encerrada: endedFor(offer, item, branchId, now),
        }
    })
}

export async function quoteOfferWindow(companyId: string, fallbackFilialId: string | null, quote: QuoteForOffers, now = new Date()): Promise<OfferWindow> {
    return offerWindowOf(await quoteOfferItems(companyId, fallbackFilialId, quote, now))
}

/**
 * Bloqueia gerar/enviar quando a oferta de algum item encerrou ou o prazo passa do fim dela (422),
 * com a mensagem e os dados para a tela oferecer as saídas (atualizar preço, remover, reduzir prazo).
 */
export async function assertOfferWindow(
    companyId: string,
    fallbackFilialId: string | null,
    quote: QuoteForOffers,
    dias: number | null,
    documento: "proposta" | "cotação",
    now = new Date(),
): Promise<OfferWindow> {
    const window = await quoteOfferWindow(companyId, fallbackFilialId, quote, now)
    const issue = offerWindowIssue(window, dias, now)
    if (!issue) return window
    const details =
        issue.code === "OFFER_ENDED"
            ? { itens: issue.itens }
            : { maxDias: issue.maxDias, ate: issue.ate.toISOString(), ofertaNome: issue.ofertaNome, itemId: issue.itemId, descricao: issue.descricao }
    throw new DomainError(422, offerWindowMessage(issue, documento), issue.code, details)
}

export interface OfferRefreshChange {
    item: IQuoteItem
    novo: IQuoteItem
    motivo: string
}

/**
 * "Atualizar preços" dos itens com oferta encerrada: cada um volta ao preço de entrada vigente
 * (outra oferta cotável ou o preço de tabela), que vira o novo piso; o preço negociado só sobe se
 * ficar abaixo dele. Produto inativo não tem preço vigente: o vendedor precisa removê-lo.
 */
export async function plannedOfferRefresh(
    companyId: string,
    fallbackFilialId: string | null,
    quote: QuoteForOffers,
    now = new Date(),
): Promise<{ changes: OfferRefreshChange[]; semPreco: Array<{ itemId: string; descricao: string }> }> {
    const ended = new Set((await quoteOfferItems(companyId, fallbackFilialId, quote, now)).filter((item) => item.encerrada).map((item) => item.itemId))
    const targets = quote.itens.filter((item) => ended.has(String(item._id)))
    if (targets.length === 0) return { changes: [], semPreco: [] }
    const products = await activeProducts(companyId, targets.map((item) => (item.productId ? String(item.productId) : "")).filter(Boolean))
    const uf = quote.filialVenda?.uf ?? ALL_UFS
    const best = await bestQuotableOffers(companyId, quoteBranchId(quote, fallbackFilialId), products, uf, now)
    const changes: OfferRefreshChange[] = []
    const semPreco: Array<{ itemId: string; descricao: string }> = []
    for (const item of targets) {
        const product = item.productId ? products.get(String(item.productId)) : undefined
        if (!product) {
            semPreco.push({ itemId: String(item._id), descricao: item.descricao })
            continue
        }
        const price = quotePriceOf(product, best, uf)
        if (!price) {
            semPreco.push({ itemId: String(item._id), descricao: item.descricao })
            continue
        }
        const { preco: piso, oferta } = price
        const preco = Math.max(item.precoUnitario, piso)
        changes.push({
            item,
            motivo: oferta ? `Oferta encerrada · agora ${oferta.nome}` : "Oferta encerrada · preço de tabela",
            novo: {
                ...item,
                offerId: oferta?.id ?? null,
                offerItemId: oferta?.itemId ?? null,
                ofertaNome: oferta?.nome ?? null,
                precoTabela: price.precoTabela,
                uf,
                pisoPreco: piso,
                precoUnitario: preco,
                subtotal: round2(preco * item.quantidade),
            },
        })
    }
    return { changes, semPreco }
}
