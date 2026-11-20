import { Suspense } from "react"
import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { Skeleton } from "@/components/ui/skeleton"
import { OffersView } from "@/features/offers/components/OffersView"

export const metadata: Metadata = { title: PAGE_TITLES.offers }

export default function OfertasPage() {
    return (
        <Suspense fallback={<Skeleton className="h-[480px] w-full" />}>
            <OffersView />
        </Suspense>
    )
}
