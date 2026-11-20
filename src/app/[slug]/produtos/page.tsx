import { Suspense } from "react"
import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ProductsView } from "@/features/products/components/ProductsView"

export const metadata: Metadata = { title: PAGE_TITLES.products }

export default function ProdutosPage() {
    return (
        <Suspense fallback={<Skeleton shape="rect" className="h-[480px]" />}>
            <ProductsView />
        </Suspense>
    )
}
