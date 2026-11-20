"use client"

import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { OFFERS_EVENT } from "@/features/offers/constants"
import { useInvalidateCatalog } from "@/features/offers/hooks/useOffers"
import { PRODUCTS_EVENT } from "../constants"

/**
 * Tempo real do catálogo: `products-updated` e `offers-updated` chegam só com ids; o cliente refaz
 * produtos e ofertas (o preço final da oferta depende do preço do produto).
 */
export function useCatalogRealtime() {
    const invalidate = useInvalidateCatalog()
    useCompanyRealtime({
        [PRODUCTS_EVENT]: () => invalidate(),
        [OFFERS_EVENT]: () => invalidate(),
    })
}
