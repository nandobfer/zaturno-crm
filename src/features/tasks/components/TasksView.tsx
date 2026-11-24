"use client"

import { useCallback, useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Building2, ListChecks, Plus, SearchX, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { fadeUp } from "@/components/motion/presets"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useAgendaAccess } from "@/features/agenda/hooks/useAgendaAccess"
import { useTaskActions } from "../hooks/useTaskActions"
import { DEFAULT_TASK_FILTERS, useTaskFilters } from "../hooks/useTaskFilters"
import { GROUPED_SITUATIONS } from "../utils/grouping"
import { useTasks, useTasksRealtime } from "../hooks/useTasks"
import { TaskFilters } from "./TaskFilters"
import { TaskFormDialog, type TaskPrefill } from "./TaskFormDialog"
import { TaskList } from "./TaskList"

const stateMotion = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

/**
 * Tela Tarefas (issue #89, menu Vendas): as tarefas da pessoa e, para o gerente e a Diretoria, as da
 * equipe. Filtros na URL, lista animada, Concluir/Adiar/Cancelar/Repassar com resposta otimista.
 */
export function TasksView() {
    const { canSeeTeam } = useAgendaAccess()
    const { filters, setFilters, reset } = useTaskFilters(canSeeTeam)
    const query = useTasks(filters)
    const team = filters.visao === "equipe"
    const members = useCompanyMembers(canSeeTeam)
    const { actions, dialogs } = useTaskActions()
    const [creating, setCreating] = useState<TaskPrefill | null>(null)
    useTasksRealtime()

    const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
    const first = query.data?.pages[0]
    const total = first?.total ?? 0
    const hasFilters = filters.busca.trim() !== "" || filters.vendedor.length > 0 || filters.situacao !== DEFAULT_TASK_FILTERS.situacao || filters.cliente !== ""
    const loadMore = useCallback(() => void query.fetchNextPage(), [query])
    const state = query.isLoading ? "loading" : query.isError ? "error" : items.length === 0 ? (hasFilters ? "no-results" : "empty") : "list"

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.tasks} description="Os próximos passos combinados com os clientes." actionLabel="Nova tarefa" actionIcon={<Plus className="h-4 w-4" aria-hidden />} onAction={() => setCreating({})} />
            <TaskFilters values={filters} onChange={setFilters} onClear={reset} total={total} canSeeTeam={first?.podeVerEquipe ?? canSeeTeam} members={members.data ?? []} />
            <AnimatePresence initial={false}>
                {filters.cliente && (
                    <motion.div key="cliente" variants={fadeUp} initial="hidden" animate="visible" exit="exit" className="-mt-3 flex flex-wrap items-center gap-2 text-sm">
                        <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden />
                        <span>
                            Só as tarefas de <strong>{items[0]?.clientNome ?? "um cliente"}</strong>
                        </span>
                        <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => setFilters({ ...filters, cliente: "" })}>
                            <X className="mr-1 h-3.5 w-3.5" aria-hidden /> Ver de todos os clientes
                        </Button>
                    </motion.div>
                )}
            </AnimatePresence>
            <CadastroTableCard>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={state} {...stateMotion}>
                        {state === "loading" && <CadastroTableSkeleton columns={team ? 5 : 4} rows={8} />}
                        {state === "error" && <ErrorState title="Não foi possível carregar as tarefas" onRetry={() => void query.refetch()} />}
                        {state === "no-results" && <EmptyState icon={SearchX} title="Nenhuma tarefa com esses filtros" actionLabel="Limpar filtros" onAction={reset} />}
                        {state === "empty" && (
                            <EmptyState
                                icon={ListChecks}
                                title={team ? "Nenhuma tarefa na equipe" : "Nenhuma tarefa"}
                                description="Registre os próximos passos combinados com os clientes."
                                actionLabel="Nova tarefa"
                                onAction={() => setCreating({})}
                            />
                        )}
                        {state === "list" && (
                            <TaskList
                                items={items}
                                actions={actions}
                                showResponsible={team}
                                grouped={GROUPED_SITUATIONS.includes(filters.situacao)}
                                grupos={first?.grupos}
                                hasMore={Boolean(query.hasNextPage)}
                                isFetchingMore={query.isFetchingNextPage}
                                onLoadMore={loadMore}
                            />
                        )}
                    </motion.div>
                </AnimatePresence>
            </CadastroTableCard>
            <TaskFormDialog prefill={creating} onOpenChange={(open) => !open && setCreating(null)} />
            {dialogs}
        </div>
    )
}
