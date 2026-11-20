"use client"

import { useMemo } from "react"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { Package } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useActiveCustomFields } from "@/features/custom-fields/hooks/useCustomFields"
import { validFieldFilters } from "@/features/custom-fields/filters"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { PRODUCTS_PATH } from "../constants"
import { useProducts } from "../hooks/useProducts"
import { useCatalogRealtime } from "../hooks/useCatalogRealtime"
import { useProductView } from "../hooks/useProductView"
import { CatalogCardGrid } from "./list/CatalogCardGrid"
import { ProductCard } from "./list/ProductCard"
import { DEFAULT_PRODUCT_FILTERS, PRODUCT_FILTER_SCHEMA, ProductFilters } from "./list/ProductFilters"
import { ProductImportMenu } from "./list/ProductImportMenu"
import { ProductTable } from "./list/ProductTable"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useStockRealtime } from "@/features/stock/hooks/useStockRealtime"

/** Lista de produtos: filtros na URL, Cards ou Lista (lembrado no navegador), preço por UF, cadastro e importação. */
export function ProductsView() {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const [urlFilters, setFilters] = useUrlFilters(DEFAULT_PRODUCT_FILTERS, PRODUCT_FILTER_SCHEMA)
    const [view, setView] = useProductView()
    const fieldsQuery = useActiveCustomFields("produtos")
    const fields = useMemo(() => fieldsQuery.data ?? [], [fieldsQuery.data])
    const fieldFilters = useMemo(() => fields.filter((def) => def.usos.filtro), [fields])
    const fieldColumns = useMemo(() => fields.filter((def) => def.usos.lista), [fields])
    // Só os filtros de campo que ainda valem: filtro antigo na URL (campo arquivado ou desmarcado) é ignorado.
    const campos = useMemo(() => validFieldFilters(urlFilters.campos, fieldFilters), [urlFilters.campos, fieldFilters])
    const filters = useMemo(() => ({ ...urlFilters, campos }), [urlFilters, campos])
    const { data, isLoading, isError, refetch } = useProducts(filters, urlFilters.campos.length === 0 || !fieldsQuery.isPending)
    useCatalogRealtime()
    useStockRealtime()
    // Coluna Disponível e filtros de estoque: só quando o servidor devolve o estoque (`stock.view` e fonte de estoque).
    const estoque = data?.estoque ?? null
    const stockBranch = estoque?.filiais.find((filial) => filial.id === estoque.filialId) ?? null
    const hasFilters = Boolean(filters.busca || filters.categoria.length || filters.situacao.length || filters.oferta || filters.campos.length || (estoque && filters.estoque.length))
    const create = () => router.push(`/${slug}${PRODUCTS_PATH}/novo`)
    // "Limpar" tira os filtros; a UF do preço e a ordenação ficam (mudam a exibição, não tiram produto da lista).
    const clearFilters = () => setFilters({ ...DEFAULT_PRODUCT_FILTERS, uf: filters.uf, ordem: filters.ordem, estoqueFilial: filters.estoqueFilial })
    const emptyState = (
        <EmptyState
            icon={Package}
            title={hasFilters ? "Nenhum produto com esses filtros" : "Nenhum produto cadastrado"}
            description={hasFilters ? "Ajuste ou limpe os filtros para ver os produtos." : "Cadastre os produtos da empresa para montar ofertas, campanhas e cotações."}
            actionLabel={hasFilters ? "Limpar filtros" : can("products.edit") ? "Novo produto" : undefined}
            onAction={hasFilters ? clearFilters : create}
        />
    )

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.products} description="Catálogo da empresa. As ofertas aplicam descontos sobre o preço dos produtos e são a única fonte de itens das cotações.">
                <ProductImportMenu />
                {can("products.edit") && (
                    <Button appearance="primary" iconBefore="plus" onClick={create}>
                        Novo produto
                    </Button>
                )}
            </CadastroHeader>

            <ProductFilters values={filters} onChange={setFilters} onClear={clearFilters} total={data?.total ?? 0} categorias={data?.categorias ?? []} fieldFilters={fieldFilters} ufsComPreco={data?.ufs ?? []} view={view} onViewChange={setView} estoque={estoque} />

            <div className="flex flex-col gap-3">
                <AnimatePresence mode="wait">
                    <motion.div key={view} {...tabMotionProps}>
                        {view === "lista" ? (
                            // Lista no padrão das tabelas de cadastro (Clientes, Usuários…): carregamento, erro e vazio dentro do cartão.
                            <CadastroTableCard>
                                {isLoading ? (
                                    <CadastroTableSkeleton columns={5 + fieldColumns.length + (estoque ? 1 : 0)} rows={8} />
                                ) : isError ? (
                                    <ErrorState onRetry={() => void refetch()} />
                                ) : !data || data.items.length === 0 ? (
                                    emptyState
                                ) : (
                                    <ProductTable items={data.items} fieldColumns={fieldColumns} uf={filters.uf} stockBranchName={stockBranch?.nome ?? null} />
                                )}
                            </CadastroTableCard>
                        ) : isLoading ? (
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
                                {Array.from({ length: 6 }, (_, index) => (
                                    <Skeleton key={index} shape="rect" className="h-[106px]" />
                                ))}
                            </div>
                        ) : isError ? (
                            <ErrorState onRetry={() => void refetch()} />
                        ) : !data || data.items.length === 0 ? (
                            <div className="rounded-md border bg-card">{emptyState}</div>
                        ) : (
                            <CatalogCardGrid items={data.items} getKey={(product) => product.id} renderItem={(product) => <ProductCard product={product} />} estimateHeight={124} minColumnWidth={320} aria-label="Produtos" />
                        )}
                    </motion.div>
                </AnimatePresence>
            </div>
        </div>
    )
}
