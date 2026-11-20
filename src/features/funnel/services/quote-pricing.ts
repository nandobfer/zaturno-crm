import { Types } from "mongoose"
import { Offer, type IOffer } from "@/lib/db/models/Offer"
import { Product, type IProduct } from "@/lib/db/models/Product"
import { finalPrice, type Discount } from "@/features/offers/constants"
import { quotableFilter } from "@/features/offers/services/offer-service"
import { ALL_UFS, resolvePrice } from "@/features/products/pricing"
import { isSellablePrice } from "@/features/products/price-rules"
import { itemLines, lineFor } from "@/features/offers/lines"

/**
 * Preço de cotação de um produto na UF da filial da venda (ADR 0004): a oferta COTÁVEL (ativa,
 * vigente, da filial da venda ou "todas") de menor preço final, com o desconto aplicado ao preço
 * cheio dessa UF; sem oferta, o preço cheio da UF. Produto sem preço nessa UF não é cotável. Usado
 * no catálogo da cotação e ao congelar itens — as telas mostram o mesmo preço que o servidor grava.
 */

export interface QuotePrice {
    /** Preço de entrada = piso do item (oferta, se houver, ou o preço cheio da UF). */
    preco: number
    /** Preço cheio da UF (tabela) na inclusão. */
    precoTabela: number
    /**
     * Oferta que dá o preço, com o desconto do à vista da linha da UF (sem desconto = 0%) e o valor
     * final das condições dela (#267; ausente = o da tabela).
     */
    oferta: { id: Types.ObjectId; itemId: Types.ObjectId; nome: string; desconto: Discount; condicoes: Record<string, number> } | null
}

type BestOffer = NonNullable<QuotePrice["oferta"]> & { preco: number }

/** Preço cheio do produto na UF (`null` = sem preço nessa UF; R$ 0,00 de dados antigos também, #54). */
export const fullPriceOf = (product: Pick<IProduct, "precos">, uf: string = ALL_UFS): number | null => {
    const preco = resolvePrice(product.precos, { uf })
    return isSellablePrice(preco) ? preco : null
}

/** Melhor oferta cotável de cada produto (só os que têm alguma e preço na UF; preço final 0 fica de fora). */
export async function bestQuotableOffers(companyId: string, filialId: string | null, products: ReadonlyMap<string, IProduct>, uf: string = ALL_UFS, now = new Date()): Promise<Map<string, BestOffer>> {
    const best = new Map<string, BestOffer>()
    if (products.size === 0) return best
    const offers = (await Offer.find({
        ...quotableFilter(companyId, filialId, now),
        "itens.productId": { $in: [...products.keys()].map((id) => new Types.ObjectId(id)) },
    })
        .select("_id nome itens")
        .lean()) as Array<Pick<IOffer, "_id" | "nome" | "itens">>
    for (const offer of offers) {
        for (const item of offer.itens) {
            const product = products.get(String(item.productId))
            // A linha da UF da venda (ou a de Todas as UFs); sem ela o produto não está na oferta nessa UF (#267).
            const line = lineFor(itemLines(item), uf)
            const cheio = product && line ? fullPriceOf(product, uf) : null
            if (!product || !line || cheio === null) continue
            const desconto: Discount = line.desconto ?? { tipo: "percentual", valor: 0 }
            const preco = finalPrice(cheio, desconto)
            if (!isSellablePrice(preco)) continue
            const current = best.get(String(product._id))
            if (!current || preco < current.preco) {
                best.set(String(product._id), { id: offer._id, itemId: item._id, nome: offer.nome, desconto: { tipo: desconto.tipo, valor: desconto.valor }, condicoes: { ...line.condicoes }, preco })
            }
        }
    }
    return best
}

/** Preço de cotação de um produto já carregado na UF; `null` se o produto não tem preço nessa UF. */
export function quotePriceOf(product: IProduct, best: ReadonlyMap<string, BestOffer>, uf: string = ALL_UFS): QuotePrice | null {
    const precoTabela = fullPriceOf(product, uf)
    if (precoTabela === null) return null
    const offer = best.get(String(product._id))
    if (!offer) return { preco: precoTabela, precoTabela, oferta: null }
    const { preco, ...oferta } = offer
    return { preco, precoTabela, oferta }
}

/** Produtos ATIVOS da empresa pelos ids (inativos e de outra empresa ficam de fora). */
export async function activeProducts(companyId: string, ids?: readonly string[]): Promise<Map<string, IProduct>> {
    const filter: Record<string, unknown> = { companyId, ativo: { $ne: false } }
    if (ids) filter._id = { $in: ids.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id)) }
    const rows = (await Product.find(filter).sort({ nome: 1 }).limit(2000).lean()) as IProduct[]
    return new Map(rows.map((row) => [String(row._id), row]))
}
