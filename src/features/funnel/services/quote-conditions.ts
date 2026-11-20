import { Types } from "mongoose"
import { Offer, type IOffer } from "@/lib/db/models/Offer"
import { PaymentCondition } from "@/lib/db/models/PaymentCondition"
import { Product, type IProduct } from "@/lib/db/models/Product"
import type { IQuoteItem } from "@/lib/db/models/Quote"
import { itemLines, lineFor } from "@/features/offers/lines"
import { conditionValues } from "@/features/offers/pricing"
import { ALL_UFS, BASE_CONDITION, conditionTotal } from "@/features/products/pricing"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const round2 = (value: number) => Math.round(value * 100) / 100

/**
 * Parcelado de cada item da cotação para o documento (#267): a cotação congela o à vista; as demais
 * condições da empresa saem com o valor da oferta do item (linha da UF da venda) ou, sem ele, o da
 * tabela da UF, no momento em que o documento é gerado. Texto por item (`"2x de R$ 721,00 · 6x de
 * R$ 255,00"`); item sem produto ou sem nenhuma condição fica de fora.
 */
export async function quoteConditionTexts(companyId: string, itens: readonly IQuoteItem[], uf: string = ALL_UFS, now = new Date()): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    const productIds = [...new Set(itens.flatMap((item) => (item.productId ? [String(item.productId)] : [])))]
    if (productIds.length === 0) return out
    const conditions = (await PaymentCondition.find({ companyId, arquivadoEm: null, chave: { $ne: BASE_CONDITION } })
        .sort({ ordem: 1 })
        .select("chave rotulo parcelas valorInformado")
        .lean()) as Array<{ chave: string; rotulo: string; parcelas: number; valorInformado: "parcela" | "total" }>
    if (conditions.length === 0) return out
    const offerIds = [...new Set(itens.flatMap((item) => (item.offerId ? [String(item.offerId)] : [])))]
    const [products, offers] = await Promise.all([
        Product.find({ companyId, _id: { $in: productIds.map((id) => new Types.ObjectId(id)) } })
            .select("precos")
            .lean() as Promise<Array<Pick<IProduct, "_id" | "precos">>>,
        offerIds.length
            ? (Offer.find({ companyId, _id: { $in: offerIds.map((id) => new Types.ObjectId(id)) } })
                  .select("itens")
                  .lean() as Promise<Array<Pick<IOffer, "_id" | "itens">>>)
            : Promise.resolve([]),
    ])
    const precos = new Map(products.map((product) => [String(product._id), product.precos]))
    const offerItems = new Map(offers.flatMap((offer) => offer.itens.map((item) => [String(item._id), item] as const)))
    for (const item of itens) {
        if (!item.productId) continue
        const offerItem = item.offerItemId ? offerItems.get(String(item.offerItemId)) : undefined
        const line = offerItem ? lineFor(itemLines(offerItem), uf) : null
        const values = conditionValues(
            precos.get(String(item.productId)),
            uf,
            conditions.map((condition) => condition.chave),
            line,
            now,
        )
        const parts = conditions.flatMap((condition) => {
            const value = values[condition.chave]
            if (!value) return []
            const parcela = condition.valorInformado === "parcela" ? value.valor : round2(conditionTotal(value.valor, condition) / condition.parcelas)
            return [`${condition.parcelas}x de ${brl(parcela)}`]
        })
        if (parts.length) out.set(String(item._id), parts.join(" · "))
    }
    return out
}
