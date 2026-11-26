"use client"

import { useCallback, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { SearchX, Users } from "lucide-react"
import { toast } from "sonner"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { BULK_BAR_CLEARANCE } from "@/components/bulk/BulkActionBar"
import { Button } from "@/components/ui/button"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { cn } from "@/lib/utils"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { BulkAssignBar } from "@/features/funnel/components/BulkAssignBar"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { portfoliosClientsParams, usePortfolioSellers, usePortfoliosClients } from "../../hooks/usePortfolios"
import { useTransferClients } from "../../hooks/usePortfolioMutations"
import { usePortfoliosFilters } from "../../hooks/usePortfoliosUrlState"
import { useSelection } from "../../hooks/useSelection"
import type { PortfoliosClientItemDto } from "../../types"
import { PortfolioClientsFilters } from "./PortfolioClientsFilters"
import { PortfolioClientsList } from "./PortfolioClientsList"
import { TransferDialog, type TransferTarget } from "./TransferDialog"
import { TransferProgress } from "./TransferProgress"

const stateMotion = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }
const CLIENT_LABEL = { singular: "cliente selecionado", plural: "clientes selecionados" }

/** Aba Clientes da tela Carteiras (issue #88): filtros na URL, seleção e "Transferir para…". */
export function PortfolioClientsTab() {
    const router = useRouter()
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const canTransfer = can("portfolios.transfer")
    const { filters, setFilters, reset } = usePortfoliosFilters()
    const query = usePortfoliosClients(filters)
    const sellers = usePortfolioSellers()
    const branches = useCompanyBranches("portfolios")
    const transfer = useTransferClients()
    const [target, setTarget] = useState<TransferTarget | null>(null)
    const [selectingAll, setSelectingAll] = useState(false)

    const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
    const ids = useMemo(() => items.map((item) => item.id), [items])
    const selection = useSelection(ids)
    const first = query.data?.pages[0]
    const total = first?.total ?? 0
    const hasFilters = filters.busca.trim() !== "" || filters.vendedor.length + filters.filial.length + filters.cidade.length + filters.compras.length + filters.alerta.length + filters.produtos.length > 0
    const productFilter = filters.produtos.length > 0
    const loadMore = useCallback(() => void query.fetchNextPage(), [query])
    const openProfile = (item: PortfoliosClientItemDto) => router.push(`/${slug}/clientes/${item.id}`)

    const selectAll = async () => {
        setSelectingAll(true)
        try {
            const body = unwrapApi((await api.get<ApiResponse<{ ids: string[]; total: number }>>(`/${slug}/portfolios/clients/ids`, { params: portfoliosClientsParams(filters) })).data)
            selection.replace(body.ids)
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível selecionar os clientes do filtro"))
        } finally {
            setSelectingAll(false)
        }
    }

    const confirm = (value: TransferTarget) =>
        transfer.mutate(value, {
            onSuccess: () => {
                setTarget(null)
                selection.clear()
            },
        })

    const state = query.isLoading ? "loading" : query.isError ? "error" : items.length === 0 ? (hasFilters ? "no-results" : "empty") : "list"

    return (
        <div className={cn("flex flex-col gap-6", selection.count > 0 && BULK_BAR_CLEARANCE)}>
            <PortfolioClientsFilters
                values={filters}
                onChange={(next) => {
                    setFilters(next)
                    selection.clear()
                }}
                onClear={reset}
                total={total}
                sellers={sellers.data ?? []}
                branches={(branches.data ?? []).map((branch) => ({ id: branch.id, nome: branch.nome }))}
                cities={first?.cidades ?? []}
                canSeeUnassigned={first?.podeVerBolsao ?? can("conversations.bolsao")}
                riskBand={first?.faixaEmRisco !== false}
                showReturnAlert={first?.devolucaoAtiva === true}
                purchaseHistoryReason={first?.historicoCompras.disponivel === false ? first.historicoCompras.motivo : null}
            />
            <CadastroTableCard>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={state} {...stateMotion}>
                        {state === "loading" && <CadastroTableSkeleton columns={5} rows={8} />}
                        {state === "error" && <ErrorState title="Não foi possível carregar os clientes" onRetry={() => void query.refetch()} />}
                        {state === "no-results" && <EmptyState icon={SearchX} title={productFilter ? "Nenhum cliente comprou esses produtos no período." : "Nenhum cliente com esses filtros"} actionLabel="Limpar filtros" onAction={reset} />}
                        {state === "empty" && <EmptyState icon={Users} title="Nenhum cliente nas suas filiais" description="Os clientes das filiais que você gere aparecem aqui." />}
                        {state === "list" && (
                            <PortfolioClientsList
                                items={items}
                                hasMore={Boolean(query.hasNextPage)}
                                isFetchingMore={query.isFetchingNextPage}
                                onLoadMore={loadMore}
                                onOpenProfile={openProfile}
                                productPurchase={productFilter}
                                selection={canTransfer ? { selected: selection.selected, onToggle: selection.toggle, onToggleAll: selection.toggleAll, allState: selection.allState } : undefined}
                            />
                        )}
                    </motion.div>
                </AnimatePresence>
            </CadastroTableCard>
            {canTransfer && (
                <BulkAssignBar
                    count={selection.count}
                    members={(sellers.data ?? []).map((seller) => ({ id: seller.id, nome: seller.nome, filiais: seller.filiais === "global" ? [] : seller.filiais }))}
                    onApply={(paraId, paraNome) => setTarget({ clientIds: selection.ids, paraId, paraNome })}
                    onClear={selection.clear}
                    disabled={transfer.isPending}
                    label={CLIENT_LABEL}
                    actionLabel="Transferir"
                    placeholder="Transferir para..."
                    footer={transfer.progress ? <TransferProgress progress={transfer.progress} /> : undefined}
                    extra={
                        selection.count < total ? (
                            <Button size="sm" variant="ghost" className="h-8 text-background hover:bg-background/10" disabled={selectingAll} onClick={() => void selectAll()}>
                                Selecionar todos os {total}
                            </Button>
                        ) : undefined
                    }
                />
            )}
            <TransferDialog target={target} pending={transfer.isPending} onOpenChange={(open) => !open && !transfer.isPending && setTarget(null)} onConfirm={confirm} />
        </div>
    )
}
