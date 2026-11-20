"use client"

import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import type { OfferDto } from "@/features/offers/types"
import type { CampaignInput } from "../schemas"
import { campaignPriceUfs, type CampaignPriceUfs } from "../utils/offer-price-ufs"

/** UFs do preço da oferta na campanha: filiais do segmento que também estão na oferta (ADR 0004, fase 8). */
export function useCampaignPriceUfs(segmento: CampaignInput["segmento"]["filiais"], offer: OfferDto | undefined): CampaignPriceUfs | null {
    const branches = useCompanyBranches("campaigns")
    if (!offer || !branches.data) return null
    return campaignPriceUfs(branches.data, segmento, offer.filiais, offer.ufs)
}
