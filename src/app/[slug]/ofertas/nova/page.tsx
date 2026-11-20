import { Suspense } from "react"
import type { Metadata } from "next"
import { Skeleton } from "@/components/ui/skeleton"
import { OfferEditor } from "@/features/offers/components/OfferEditor"

export const metadata: Metadata = { title: "Nova oferta" }

export default function NovaOfertaPage() {
    return (
        <Suspense fallback={<Skeleton className="h-[480px] w-full" />}>
            <OfferEditor />
        </Suspense>
    )
}
