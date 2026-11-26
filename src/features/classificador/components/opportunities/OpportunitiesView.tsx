"use client"

import { useCallback, useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Building2, Lock, Award, SearchX, UserCheck } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { ListFilters } from "@/features/cadastros/components/ListFilters"
import { ClientSheet } from "@/features/clients/components/ClientSheet"
import { useCompanyBranches, useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { DUE_STATUSES } from "../../constants"
import { useClassificadorStatus } from "../../hooks/useClassificador"
import { DEFAULT_OPPORTUNITY_FILTERS, useOpportunities, useOpportunityFilters } from "../../hooks/useOpportunities"
import { ClassificadorListFilters } from "../ClassificadorListFilters"
import { OpportunitiesList } from "./OpportunitiesList"
import { OpportunityTotals } from "./OpportunityTotals"

const stateMotion = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

/**
 * Agente Classificador › Oportunidades: clientes no Momento de recompra ou Atrasados, da melhor classe
 * para a pior, com os totais por classe no topo e os filtros na URL. Vendedor vê a própria carteira,
 * gerente as filiais dele.
 */
export function OpportunitiesView() {
    const { can, isLoading: loadingPermissions } = usePermissions()
    const status = useClassificadorStatus()
    const allowed = can("classificador.opportunities")
    const on = status.data?.ativo === true
    const [filters, setFilters, reset] = useOpportunityFilters()
    const query = useOpportunities(filters, allowed && on)
    const branches = useCompanyBranches("clients")
    const members = useCompanyMembers(allowed && on)
    const [openClient, setOpenClient] = useState<string | null>(null)
    const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
    const first = query.data?.pages[0]
    const loadMore = useCallback(() => void query.fetchNextPage(), [query])
    const hasFilters = JSON.stringify(filters) !== JSON.stringify(DEFAULT_OPPORTUNITY_FILTERS)

    if (!loadingPermissions && !allowed) return <EmptyState icon={Lock} title="Sem acesso às oportunidades" description="Seu cargo não permite ver as oportunidades do Agente Classificador." />
    if (status.data && !on) return <EmptyState icon={Award} title="Agente Classificador desligado" description="As oportunidades aparecem quando o administrador liga o Classificador em Configurações." />

    const state = query.isLoading || status.isLoading ? "loading" : query.isError ? "error" : items.length === 0 ? "empty" : "list"
    const branchOptions = (branches.data ?? []).map((branch) => ({ value: branch.id, label: `${branch.codigo} · ${branch.nome}` }))

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.opportunities} description="Clientes no momento de comprar de novo, começando pelos melhores." />
            {first && <OpportunityTotals totals={first.totais} classes={first.classes} />}
            <ListFilters total={first?.total ?? 0} onClear={reset}>
                <ClassificadorListFilters classes={first?.classes ?? status.data?.classes ?? []} classe={filters.classe} recompra={filters.recompra} statuses={DUE_STATUSES} onChange={(patch) => setFilters({ ...filters, ...patch })} />
                {branchOptions.length > 1 && (
                    <FilterGroup label="Filial" className="min-w-[180px] flex-1">
                        <CadastroMultiSelect options={branchOptions} selected={filters.filial} onSelect={(filial) => setFilters({ ...filters, filial })} placeholder="Todas" icon={Building2} searchable searchPlaceholder="Buscar filial..." />
                    </FilterGroup>
                )}
                <FilterGroup label="Vendedor" className="min-w-[180px] flex-1">
                    <CadastroMultiSelect options={(members.data ?? []).map((member) => ({ value: member.id, label: member.nome }))} selected={filters.vendedor} onSelect={(vendedor) => setFilters({ ...filters, vendedor })} placeholder="Todos" icon={UserCheck} searchable searchPlaceholder="Buscar vendedor..." />
                </FilterGroup>
            </ListFilters>
            <CadastroTableCard>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={state} {...stateMotion}>
                        {state === "loading" && <CadastroTableSkeleton columns={7} rows={8} />}
                        {state === "error" && <ErrorState title="Não foi possível carregar. Tente de novo." onRetry={() => void query.refetch()} retryLabel="Tentar de novo" />}
                        {state === "empty" && (
                            <EmptyState icon={SearchX} title="Nenhum cliente no momento de recompra com esses filtros." actionLabel={hasFilters ? "Limpar filtros" : undefined} onAction={hasFilters ? reset : undefined} />
                        )}
                        {state === "list" && <OpportunitiesList items={items} hasMore={Boolean(query.hasNextPage)} isFetchingMore={query.isFetchingNextPage} onLoadMore={loadMore} onOpen={(item) => setOpenClient(item.id)} />}
                    </motion.div>
                </AnimatePresence>
            </CadastroTableCard>
            <ClientSheet clientId={openClient} onOpenChange={(open) => !open && setOpenClient(null)} />
        </div>
    )
}
