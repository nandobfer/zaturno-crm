"use client"

import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { isSelectableOffer, OFFER_SITUATION_LABEL } from "@/features/offers/constants"
import { useOffer } from "@/features/offers/hooks/useOffers"
import { formatVigencia } from "@/features/offers/utils/vigencia"
import { useProductOptions } from "@/features/products/hooks/useProducts"
import { allUfsPriceOn, formatStoredPrice } from "@/features/products/price-label"
import { todayBrasilia } from "@/features/offers/pricing"
import type { CampaignInput } from "../../../schemas"
import { CampaignOfferPrices } from "../CampaignOfferPrices"
import { MissingNotice, SummaryRow } from "./SummaryParts"

/** Oferta (nome, situação, vigência, produtos com preço), produtos avulsos a preço cheio ou "Sem oferta". */
export function SummaryOffer({
    offerId,
    oferta,
    segmento,
}: {
    offerId: string | null | undefined
    oferta?: CampaignInput["oferta"]
    segmento: CampaignInput["segmento"]["filiais"]
}) {
    const modo = oferta?.modo ?? "oferta"
    if (modo === "nenhuma") {
        return (
            <dl>
                <SummaryRow label="Oferta">Sem oferta: a campanha não divulga produto.</SummaryRow>
            </dl>
        )
    }
    if (modo === "produtos") return <SummaryProducts productIds={oferta?.productIds ?? []} />
    return <SummaryRegisteredOffer offerId={offerId} segmento={segmento} />
}

function SummaryProducts({ productIds }: { productIds: string[] }) {
    const products = useProductOptions("", productIds, productIds.length > 0)
    if (!productIds.length) return <MissingNotice>Nenhum produto escolhido.</MissingNotice>
    if (products.isLoading) return <Skeleton shape="rect" className="h-20" />
    return (
        <dl>
            <SummaryRow label="Oferta">Produtos avulsos (preço cheio)</SummaryRow>
            <SummaryRow label="Produtos">
                <ul className="space-y-0.5">
                    {(products.data ?? [])
                        .filter((product) => productIds.includes(product.id))
                        .map((product) => (
                            <li key={product.id} className="flex flex-wrap items-baseline gap-x-2">
                                <span>{product.nome}</span>
                                <span className="font-mono text-xs text-muted-foreground">{product.sku}</span>
                                <span className="font-mono tabular-nums">{formatStoredPrice(allUfsPriceOn(product.precosBase, todayBrasilia()))}</span>
                            </li>
                        ))}
                </ul>
            </SummaryRow>
        </dl>
    )
}

function SummaryRegisteredOffer({ offerId, segmento }: { offerId: string | null | undefined; segmento: CampaignInput["segmento"]["filiais"] }) {
    const offer = useOffer(offerId ?? null)
    if (!offerId) return <MissingNotice>Nenhuma oferta escolhida.</MissingNotice>
    if (offer.isLoading) return <Skeleton shape="rect" className="h-20" />
    if (!offer.data) return <MissingNotice>Não foi possível carregar a oferta.</MissingNotice>
    const data = offer.data
    const selectable = isSelectableOffer(data)
    return (
        <dl>
            <SummaryRow label="Oferta">
                <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{data.nome}</span>
                    <Lozenge appearance={selectable ? "success" : "warning"}>{OFFER_SITUATION_LABEL[data.situacao]}</Lozenge>
                </span>
                {!selectable && <span className="mt-1 block text-xs text-warning">A oferta não está mais ativa: escolha outra, produtos avulsos ou siga sem oferta.</span>}
            </SummaryRow>
            <SummaryRow label="Vigência">
                <span className="tabular-nums">{formatVigencia(data.vigencia)}</span>
            </SummaryRow>
            <SummaryRow label="Produtos">
                <CampaignOfferPrices offer={data} segmento={segmento} />
            </SummaryRow>
        </dl>
    )
}
