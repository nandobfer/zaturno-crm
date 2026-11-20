"use client"

import { useSearchParams } from "next/navigation"
import { Package } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useProduct } from "../hooks/useProducts"
import { useCatalogRealtime } from "../hooks/useCatalogRealtime"
import { useActiveCustomFields, useCustomFieldsRealtime } from "@/features/custom-fields/hooks/useCustomFields"
import { ProductForm, type ProductTab } from "./form/ProductForm"

const TABS: readonly ProductTab[] = ["geral", "precos", "ofertas", "estoque"]

/** Página do produto: novo (sem id) ou edição (`?aba=precos|ofertas|estoque` abre a aba; Estoque só com a aba visível). Espera os campos da empresa para montar o formulário. */
export function ProductEditor({ id }: { id?: string }) {
    const searchParams = useSearchParams()
    const { data, isLoading, isError, error, refetch } = useProduct(id)
    const fields = useActiveCustomFields("produtos")
    useCatalogRealtime()
    useCustomFieldsRealtime()
    const defs = fields.data ?? []
    const aba = searchParams?.get("aba") as ProductTab | null

    const loading = (
        <div aria-busy="true">
            <Skeleton shape="rect" className="h-[480px]" />
        </div>
    )
    if (fields.isLoading) return loading
    if (!id) return <ProductForm product={null} defs={defs} />
    if (isLoading) return loading
    if (isError) {
        const status = (error as { response?: { status?: number } } | null)?.response?.status
        if (status === 404) return <EmptyState icon={Package} title="Produto não encontrado" description="Ele não existe ou foi excluído." />
        return <ErrorState title="Não foi possível carregar o produto" onRetry={() => void refetch()} />
    }
    if (!data) return null
    return <ProductForm key={data.id} product={data} defs={defs} initialTab={aba && TABS.includes(aba) ? aba : "geral"} />
}
