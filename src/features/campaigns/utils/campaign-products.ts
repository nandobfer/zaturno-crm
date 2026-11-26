import type { CampaignInput, CampaignProductsInput } from "../schemas"

/** O que a campanha divulga no formulário → base dos indicados do Agente Classificador. */

export function campaignProducts(oferta: CampaignInput["oferta"] | undefined, offerId: string | null | undefined): CampaignProductsInput | null {
    if (!oferta) return null
    return { modo: oferta.modo, offerId: offerId ?? null, productIds: oferta.productIds ?? [] }
}

/** Tem oferta escolhida (modo oferta) ou produtos avulsos (modo produtos). */
export function campaignHasProducts(oferta: CampaignInput["oferta"] | undefined, offerId: string | null | undefined): boolean {
    if (!oferta) return false
    if (oferta.modo === "oferta") return Boolean(offerId)
    if (oferta.modo === "produtos") return (oferta.productIds ?? []).length > 0
    return false
}
