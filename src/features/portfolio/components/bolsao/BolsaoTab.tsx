"use client"

import { useCallback, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { Inbox, SearchX } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { BULK_BAR_CLEARANCE } from "@/components/bulk/BulkActionBar"
import { cn } from "@/lib/utils"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useClientBolsao, type ClientBolsaoFilters } from "@/features/clients/hooks/useClientBolsao"
import type { ClientBolsaoItemDto } from "@/features/clients/types"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { usePending, usePortfolioSellers } from "@/features/portfolios/hooks/usePortfolios"
import { useTransferClients } from "@/features/portfolios/hooks/usePortfolioMutations"
import { useSelection } from "@/features/portfolios/hooks/useSelection"
import { BolsaoAssignBar } from "@/features/portfolios/components/bolsao/BolsaoAssignBar"
import { FulfillBanner } from "@/features/portfolios/components/bolsao/FulfillBanner"
import { RequestClientDialog } from "@/features/portfolios/components/requests/RequestClientDialog"
import { useBolsaoTabFilters } from "../../hooks/usePortfolioUrlState"
import { useTakeBolsaoClient } from "../../hooks/useTakeBolsaoClient"
import { BolsaoFilters } from "./BolsaoFilters"
import { BolsaoList } from "./BolsaoList"

const stateMotion = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

interface BolsaoTabProps {
    /**
     * Tela Carteiras (issue #88): filtro de filial, seleção com "Atribuir a…" (`portfolios.transfer`) e o
     * atendimento de "Pedir mais clientes" (`?pedido=`). Sem ela, a aba da Minha carteira.
     */
    management?: boolean
}

/**
 * Aba Bolsão (issue #50): os clientes sem dono das filiais da pessoa, primeiro os com conversa
 * esperando. Na Minha carteira, "Pedir para minha carteira" (issue #88); na tela Carteiras, atribuir.
 */
export function BolsaoTab({ management = false }: BolsaoTabProps) {
    const router = useRouter()
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const { filters, setFilters, reset } = useBolsaoTabFilters()
    const apiFilters = useMemo<ClientBolsaoFilters>(
        () => ({ busca: filters.busca_bolsao, cidade: filters.cidade, motivo: filters.motivo, filial: management ? filters.filial_bolsao : [], esperando: filters.esperando === "1" }),
        [filters, management],
    )
    const query = useClientBolsao(apiFilters)
    const take = useTakeBolsaoClient()
    const canAssign = management && can("portfolios.transfer")
    const branches = useCompanyBranches("portfolios")
    const sellers = usePortfolioSellers(canAssign)
    const pending = usePending(management && Boolean(filters.pedido))
    const pedido = management && filters.pedido ? (pending.data?.pedidos.find((item) => item.id === filters.pedido && item.tipo === "mais_clientes") ?? null) : null
    const transfer = useTransferClients()
    const [requesting, setRequesting] = useState<ClientBolsaoItemDto | null>(null)

    const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
    const ids = useMemo(() => items.map((item) => item.id), [items])
    const selection = useSelection(ids)
    const first = query.data?.pages[0]
    const hasFilters = filters.busca_bolsao.trim() !== "" || filters.cidade.length + filters.motivo.length + (management ? filters.filial_bolsao.length : 0) > 0 || filters.esperando === "1"
    const loadMore = useCallback(() => void query.fetchNextPage(), [query])
    const openProfile = (item: ClientBolsaoItemDto) => router.push(`/${slug}/clientes/${item.id}`)
    const onTake = can("conversations.take")
        ? (item: ClientBolsaoItemDto) => item.conversaEsperando && take.mutate({ clientId: item.id, conversationId: item.conversaEsperando.id })
        : undefined
    const onRequest = !management && can("clients.portfolio.request") ? setRequesting : undefined

    const assign = (paraId: string, paraNome: string | null) =>
        transfer.mutate(
            { clientIds: selection.ids, paraId, paraNome, requestId: pedido?.id },
            {
                onSuccess: (result) => {
                    selection.clear()
                    if (pedido && result.transferidos) setFilters({ ...filters, pedido: "" })
                },
            },
        )

    const state = query.isLoading ? "loading" : query.isError ? "error" : items.length === 0 ? (hasFilters ? "no-results" : "empty") : "list"

    return (
        <div className={cn("flex flex-col gap-6", canAssign && selection.count > 0 && BULK_BAR_CLEARANCE)}>
            <FulfillBanner pedido={pedido} onClose={() => setFilters({ ...filters, pedido: "" })} />
            <BolsaoFilters
                values={filters}
                onChange={setFilters}
                onClear={reset}
                total={first?.total ?? 0}
                cities={first?.cidades ?? []}
                branches={management ? (branches.data ?? []).map((branch) => ({ id: branch.id, nome: branch.nome })) : undefined}
            />
            <CadastroTableCard>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={state} {...stateMotion}>
                        {state === "loading" && <CadastroTableSkeleton columns={5} rows={8} />}
                        {state === "error" && <ErrorState title="Não foi possível carregar o Bolsão" onRetry={() => void query.refetch()} />}
                        {state === "no-results" && <EmptyState icon={SearchX} title="Nenhum cliente com esses filtros" actionLabel="Limpar filtros" onAction={reset} />}
                        {state === "empty" && <EmptyState icon={Inbox} title="Nenhum cliente no Bolsão" description="Os clientes sem dono das suas filiais aparecem aqui." />}
                        {state === "list" && (
                            <BolsaoList
                                items={items}
                                hasMore={Boolean(query.hasNextPage)}
                                isFetchingMore={query.isFetchingNextPage}
                                onLoadMore={loadMore}
                                onOpenProfile={openProfile}
                                onTake={onTake}
                                takingId={take.isPending ? (take.variables?.clientId ?? null) : null}
                                onRequest={onRequest}
                                selection={canAssign ? { selected: selection.selected, onToggle: selection.toggle, onToggleAll: selection.toggleAll, allState: selection.allState } : undefined}
                            />
                        )}
                    </motion.div>
                </AnimatePresence>
            </CadastroTableCard>
            {canAssign && (
                <BolsaoAssignBar count={selection.count} sellers={sellers.data ?? []} pedido={pedido} pending={transfer.isPending} progress={transfer.progress} onAssign={assign} onClear={selection.clear} />
            )}
            {onRequest && <RequestClientDialog client={requesting ? { id: requesting.id, nome: requesting.razaoSocial } : null} onOpenChange={(open) => !open && setRequesting(null)} />}
        </div>
    )
}
