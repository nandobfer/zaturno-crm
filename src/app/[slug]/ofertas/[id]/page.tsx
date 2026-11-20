import { Suspense } from "react"
import type { Metadata } from "next"
import { Skeleton } from "@/components/ui/skeleton"
import { OfferEditor } from "@/features/offers/components/OfferEditor"

export const metadata: Metadata = { title: "Oferta" }

export default async function OfertaPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    return (
        <Suspense fallback={<Skeleton className="h-[480px] w-full" />}>
            <OfferEditor id={id} />
        </Suspense>
    )
}
