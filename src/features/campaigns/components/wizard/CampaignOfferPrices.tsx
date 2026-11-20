"use client"

import { AlertTriangle, MapPin } from "lucide-react"
import { OfferUfPrice, OfferUfPriceChips } from "@/features/offers/components/shared/OfferUfPrice"
import { hasSellableFinalPrice, periodFromForm, todayBrasilia } from "@/features/offers/pricing"
import type { OfferDto } from "@/features/offers/types"
import { useCampaignPriceUfs } from "../../hooks/useCampaignPriceUfs"
import type { CampaignInput } from "../../schemas"

const ufText = (ufs: string[]) => (ufs.length === 0 ? "Todas as UFs" : ufs.join(", "))

/**
 * Preço de cada produto da oferta na campanha (ADR 0004, fase 8): faixa nas UFs das filiais do
 * segmento que estão na oferta, com o detalhe por UF em chips e o aviso de preço que muda na vigência.
 * Produto com preço final R$ 0,00 em todas essas UFs fica de fora (só ele; #54).
 */
export function CampaignOfferPrices({ offer, segmento }: { offer: OfferDto; segmento: CampaignInput["segmento"]["filiais"] }) {
    const price = useCampaignPriceUfs(segmento, offer)
    if (!price) return null
    const periodo = periodFromForm(offer.vigenciaDias)
    const today = todayBrasilia()
    const itens = offer.itens.filter((item) => hasSellableFinalPrice(item.precosBase, price.ufs, item.linhas, periodo, today))
    return (
        <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                Preço nas UFs das filiais do segmento que estão na oferta: {ufText(price.ufs)}
            </p>
            {price.semFilialEmComum && (
                <p role="alert" className="flex items-start gap-1.5 rounded-md border border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning p-2 text-xs text-warning">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />A oferta não vale para nenhuma filial do segmento: os preços abaixo são os das filiais da oferta.
                </p>
            )}
            <ul className="space-y-2">
                {itens.map((item) => (
                    <li key={item.id} className="space-y-1 rounded-md border p-2">
                        <span className="flex items-center justify-between gap-2 text-xs">
                            <span className="min-w-0 truncate">
                                <span className="font-mono text-muted-foreground">{item.sku}</span> · {item.nome}
                            </span>
                            <OfferUfPrice precosBase={item.precosBase} ufs={price.ufs} linhas={item.linhas} periodo={periodo} unidade={item.unidade} detail="none" className="shrink-0 items-end" />
                        </span>
                        <OfferUfPriceChips precosBase={item.precosBase} ufs={price.ufs} linhas={item.linhas} periodo={periodo} />
                    </li>
                ))}
            </ul>
        </div>
    )
}
