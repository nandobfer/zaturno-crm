"use client"

import { Tag } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useCatalogRealtime } from "@/features/products/hooks/useCatalogRealtime"
import { useOffer } from "../hooks/useOffers"
import { OfferForm } from "./form/OfferForm"

/** Página da oferta: nova (sem id) ou edição. */
export function OfferEditor({ id }: { id?: string }) {
    const { data, isLoading, isError, error, refetch } = useOffer(id)
    useCatalogRealtime()

    if (!id) return <OfferForm offer={null} />
    if (isLoading) return <Skeleton shape="rect" className="h-[480px]" aria-busy="true" />
    if (isError) {
        const status = (error as { response?: { status?: number } } | null)?.response?.status
        if (status === 404) return <EmptyState icon={Tag} title="Oferta não encontrada" description="Ela não existe ou está fora do seu escopo." />
        return <ErrorState title="Não foi possível carregar a oferta" onRetry={() => void refetch()} />
    }
    if (!data) return null
    return <OfferForm key={`${data.id}-${data.travada}`} offer={data} />
}
