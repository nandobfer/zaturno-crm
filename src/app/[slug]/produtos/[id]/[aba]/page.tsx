import { Suspense } from "react"
import type { Metadata } from "next"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ProductEditor } from "@/features/products/components/ProductEditor"

export const metadata: Metadata = { title: "Produto" }

/** Uma aba do produto (`/{empresa}/produtos/{id}/precos`, ZC-27); a tela lê a aba do caminho. */
export default async function ProdutoAbaPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    return (
        <Suspense fallback={<Skeleton shape="rect" className="h-[480px]" />}>
            <ProductEditor id={id} />
        </Suspense>
    )
}
