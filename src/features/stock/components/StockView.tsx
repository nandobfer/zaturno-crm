"use client"

import { Warehouse } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Skeleton } from "@/components/zaturno/skeleton"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useStockAccess, useStockMatrix } from "../hooks/useStock"
import { useStockRealtime } from "../hooks/useStockRealtime"
import { DEFAULT_STOCK_FILTERS, STOCK_FILTER_SCHEMA, StockFilters } from "./StockFilters"
import { StockImportMenu } from "./StockImportMenu"
import { StockMatrixTable } from "./StockMatrixTable"

/** Tela Estoque (Cadastros): uma linha por produto e as filiais lado a lado; filtros no link da página. */
export function StockView() {
    const access = useStockAccess()
    const [filters, setFilters] = useUrlFilters(DEFAULT_STOCK_FILTERS, STOCK_FILTER_SCHEMA)
    const { data, isLoading, isError, refetch } = useStockMatrix(filters, access.enabled)
    useStockRealtime()
    const hasFilters = Boolean(filters.busca || filters.filial.length || filters.categoria.length || filters.situacao.length)
    const clear = () => setFilters(DEFAULT_STOCK_FILTERS)

    if (access.isLoading)
        return (
            <div aria-busy="true">
                <Skeleton shape="rect" className="h-[480px]" />
            </div>
        )
    if (!access.enabled) {
        return <EmptyState icon={Warehouse} title="Esta empresa não usa estoque" description="Para ver o estoque por filial, escolha a fonte do estoque em Configurações › Fontes de dados." />
    }

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.stock} description={`Disponível e situação de cada produto nas filiais da empresa. Fonte: ${access.fonte?.nome ?? "—"}.`}>
                <StockImportMenu fonte={access.fonte?.conector ?? null} />
            </CadastroHeader>

            <StockFilters values={filters} onChange={setFilters} onClear={clear} total={data?.total ?? 0} filiais={data?.todasFiliais ?? []} categorias={data?.categorias ?? []} />

            <CadastroTableCard>
                {isLoading ? (
                    <CadastroTableSkeleton columns={5} rows={8} />
                ) : isError ? (
                    <ErrorState onRetry={() => void refetch()} />
                ) : !data || data.items.length === 0 ? (
                    <EmptyState
                        icon={Warehouse}
                        title={hasFilters ? "Nenhum produto com esses filtros" : "Nenhum produto ativo"}
                        description={hasFilters ? "Ajuste ou limpe os filtros para ver o estoque." : "Cadastre os produtos da empresa para acompanhar o estoque por filial."}
                        actionLabel={hasFilters ? "Limpar filtros" : undefined}
                        onAction={hasFilters ? clear : undefined}
                    />
                ) : (
                    <StockMatrixTable items={data.items} filiais={data.filiais} />
                )}
            </CadastroTableCard>
        </div>
    )
}
