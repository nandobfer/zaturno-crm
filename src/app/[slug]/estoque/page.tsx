import { Suspense } from "react"
import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { Skeleton } from "@/components/zaturno/skeleton"
import { StockView } from "@/features/stock/components/StockView"

export const metadata: Metadata = { title: PAGE_TITLES.stock }

export default function EstoquePage() {
    return (
        <Suspense fallback={<Skeleton shape="rect" className="h-[480px]" />}>
            <StockView />
        </Suspense>
    )
}
