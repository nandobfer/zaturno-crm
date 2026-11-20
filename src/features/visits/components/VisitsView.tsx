"use client"

import { useCallback, useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { MapPinned, SearchX } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useVisitFilters } from "../hooks/useVisitFilters"
import { useVisitConfig, useVisits } from "../hooks/useVisits"
import { useVisitOutbox } from "../offline/useVisitOutbox"
import type { VisitDto } from "../types"
import { VisitDetailsDialog } from "./VisitDetailsDialog"
import { VisitFilters } from "./VisitFilters"
import { VisitInProgressCard } from "./VisitInProgressCard"
import { VisitList } from "./VisitList"

const stateMotion = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

/**
 * Tela Visitas (issue #51, menu Vendas): as visitas da pessoa e, para o gerente e a Diretoria, as da equipe.
 * Filtros na URL (período, resultado, status, Minha / Da equipe e vendedor), lista animada e o detalhe.
 * Desligar Visitas não esconde o que já foi registrado.
 */
export function VisitsView() {
    const { can, escoposRestritos } = usePermissions()
    const canSeeTeam = can("visits.team") && !escoposRestritos.includes("carteira")
    const { values, filters, setFilters, reset } = useVisitFilters(canSeeTeam)
    const query = useVisits(filters)
    const config = useVisitConfig()
    const team = filters.visao === "equipe"
    const members = useCompanyMembers(canSeeTeam)
    const outbox = useVisitOutbox()
    const [open, setOpen] = useState<VisitDto | null>(null)

    const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
    const pendingIds = useMemo(() => new Set(outbox.map((item) => item.visitId)), [outbox])
    const first = query.data?.pages[0]
    const total = first?.total ?? 0
    const hasFilters = Boolean(values.de || values.ate) || values.resultado.length + values.status.length + filters.vendedor.length > 0
    const loadMore = useCallback(() => void query.fetchNextPage(), [query])
    const state = query.isLoading ? "loading" : query.isError ? "error" : items.length === 0 ? (hasFilters ? "no-results" : "empty") : "list"
    const disabled = config.data && !config.data.ativo

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.visits} description={disabled ? "Visitas está desligado nesta empresa. As visitas registradas continuam aqui." : "Check-in, check-out e o resultado de cada visita."} />
            <VisitInProgressCard />
            <VisitFilters values={values} onChange={setFilters} onClear={reset} total={total} canSeeTeam={first?.podeVerEquipe ?? canSeeTeam} members={members.data ?? []} />
            <CadastroTableCard>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={state} {...stateMotion}>
                        {state === "loading" && <CadastroTableSkeleton columns={team ? 7 : 6} rows={8} />}
                        {state === "error" && <ErrorState title="Não foi possível carregar as visitas" onRetry={() => void query.refetch()} />}
                        {state === "no-results" && <EmptyState icon={SearchX} title="Nenhuma visita com esses filtros" actionLabel="Limpar filtros" onAction={reset} />}
                        {state === "empty" && (
                            <EmptyState
                                icon={MapPinned}
                                title={team ? "Nenhuma visita na equipe" : "Nenhuma visita"}
                                description="Faça o check-in no compromisso de visita, no Meu dia, na Minha carteira ou na ficha do cliente."
                            />
                        )}
                        {state === "list" && (
                            <VisitList items={items} showSeller={team} pendingIds={pendingIds} hasMore={Boolean(query.hasNextPage)} isFetchingMore={query.isFetchingNextPage} onLoadMore={loadMore} onOpen={setOpen} />
                        )}
                    </motion.div>
                </AnimatePresence>
            </CadastroTableCard>
            <VisitDetailsDialog visit={open} onOpenChange={(next) => !next && setOpen(null)} />
        </div>
    )
}
