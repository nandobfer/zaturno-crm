import { Branch } from "@/lib/db/models/Branch"
import type { IOffer } from "@/lib/db/models/Offer"
import { basePriceTimeline } from "@/features/products/pricing"
import { branchDirectory, offerUfList, productsById } from "@/features/offers/services/offer-dto"
import { periodFromDates, sellableOfferItems, todayBrasilia } from "@/features/offers/pricing"
import { itemLines } from "@/features/offers/lines"
import { campaignPriceUfs } from "../utils/offer-price-ufs"

/**
 * A oferta tem algum produto com preço final nas UFs da campanha (R$ 0,00 = brinde, ZC-35; #132)? A mesma
 * conta do passo Oferta do assistente: UFs das filiais ativas do segmento que estão na oferta.
 */
export async function offerHasSellableItem(companyId: string, offer: Pick<IOffer, "filiais" | "vigencia" | "itens">, segmento: "todas" | readonly string[]): Promise<boolean> {
    const [directory, branches, products] = await Promise.all([
        branchDirectory(companyId),
        Branch.find({ companyId, ativa: true }).select("_id uf").lean(),
        productsById(
            companyId,
            offer.itens.map((item) => item.productId),
        ),
    ])
    const oferta = offer.filiais === "todas" ? "todas" : offer.filiais.map((id) => ({ id: String(id) }))
    const { ufs } = campaignPriceUfs(
        branches.map((branch) => ({ id: String(branch._id), uf: branch.uf })),
        segmento,
        oferta,
        offerUfList(offer.filiais, directory),
    )
    const itens = offer.itens.flatMap((item) => {
        const product = products.get(String(item.productId))
        return product ? [{ precosBase: basePriceTimeline(product.precos), linhas: itemLines(item) }] : []
    })
    return sellableOfferItems(itens, ufs, periodFromDates(offer.vigencia), todayBrasilia()).length > 0
}
