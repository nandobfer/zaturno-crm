import { Types } from "mongoose"
import { Offer } from "@/lib/db/models/Offer"

/**
 * Fim da oferta mais próxima entre os itens de uma cotação (base da validade quando o envio não tem prazo).
 * Compartilhado pela Lista do funil (`loadQuoteFacts`) e pela cotação não fechada (GO-DEV-968), para as duas
 * contas nunca divergirem.
 */

type OfferItem = { offerId?: Types.ObjectId | string | null }

/** Fim da vigência das ofertas ATIVAS com fim definido, por id da oferta. */
export async function loadOfferEnds(companyId: string, quotes: ReadonlyArray<{ itens?: readonly OfferItem[] | null }>): Promise<Map<string, Date>> {
    const offerIds = [...new Set(quotes.flatMap((quote) => (quote.itens ?? []).map((item) => item.offerId).filter(Boolean).map(String)))].map((id) => new Types.ObjectId(id))
    if (!offerIds.length) return new Map()
    const offers = await Offer.find({ companyId, _id: { $in: offerIds } }).select("_id ativa vigencia").lean()
    return new Map(offers.filter((offer) => offer.ativa && offer.vigencia?.fim).map((offer) => [String(offer._id), new Date(offer.vigencia!.fim!)]))
}

export function earliestOfferEnd(quote: { itens?: readonly OfferItem[] | null }, offerEnd: ReadonlyMap<string, Date>): Date | null {
    const ends = (quote.itens ?? []).map((item) => (item.offerId ? offerEnd.get(String(item.offerId)) : undefined)).filter((end): end is Date => Boolean(end))
    return ends.length ? new Date(Math.min(...ends.map((end) => end.getTime()))) : null
}
