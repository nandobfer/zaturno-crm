import { Suspense } from "react"
import type { Metadata } from "next"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ProductEditor } from "@/features/products/components/ProductEditor"

export const metadata: Metadata = { title: "Novo produto" }

export default function NovoProdutoPage() {
    return (
        <Suspense fallback={<Skeleton shape="rect" className="h-[480px]" />}>
            <ProductEditor />
        </Suspense>
    )
}
