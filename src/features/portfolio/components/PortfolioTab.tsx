"use client"

import { useCallback, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { Briefcase, SearchX } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { CadastroTableCard } from "@/features/cadastros/components/CadastroTableCard"
import { CadastroTableSkeleton } from "@/features/cadastros/components/CadastroTableSkeleton"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { PortfolioItemDto } from "@/features/clients/types"
import type { LeadStage } from "@/features/funnel/constants"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { AppointmentFormDialog, type AppointmentDialogState } from "@/features/agenda/components/AppointmentFormDialog"
import { TaskFormDialog, type TaskPrefill } from "@/features/tasks/components/TaskFormDialog"
import { useCreateClientLead } from "../hooks/useCreateClientLead"
import { usePortfolio } from "../hooks/usePortfolio"
import { usePortfolioFilters } from "../hooks/usePortfolioUrlState"
import { PortfolioFilters } from "./PortfolioFilters"
import { PortfolioList } from "./PortfolioList"
import { useClassificadorStatus } from "@/features/classificador/hooks/useClassificador"
import { ReturnWarningBanner } from "./ReturnWarningBanner"
import { useVisitLauncher } from "@/features/visits/components/useVisitLauncher"

interface PortfolioTabProps {
    /** "Ver o Bolsão" na carteira vazia (só com a permissão). */
    onOpenBolsao?: () => void
    /** "Pedir mais clientes" na carteira vazia, para quem não vê o Bolsão (issue #88). */
    onRequestMore?: () => void
}

const stateMotion = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

/** Aba Minha carteira: filtros na URL, lista em ordem de prioridade e os estados da tela. */
export function PortfolioTab({ onOpenBolsao, onRequestMore }: PortfolioTabProps) {
    const router = useRouter()
    const slug = useCompanySlug()
    const { can, escoposRestritos } = usePermissions()
    // A tela decide pelo escopo do usuário; o servidor confirma (`podeVerEquipe`) e recusa a equipe com carteira restrita.
    const canSeeTeam = !escoposRestritos.includes("carteira")
    const classificador = useClassificadorStatus().data
    const classificadorClasses = classificador?.ativo ? classificador.classes : null
    const { filters, setFilters, reset } = usePortfolioFilters(canSeeTeam, Boolean(classificadorClasses))
    const query = usePortfolio(filters)
    const team = filters.visao === "equipe"
    const members = useCompanyMembers(team)
    const createLead = useCreateClientLead()
    const canAgenda = can("agenda.own")
    const [task, setTask] = useState<TaskPrefill | null>(null)
    const [appointment, setAppointment] = useState<AppointmentDialogState>(null)
    const visits = useVisitLauncher()

    const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
    const first = query.data?.pages[0]
    const total = first?.total ?? 0
    const hasFilters = filters.busca.trim() !== "" || filters.compras.length + filters.vendedor.length + filters.classe.length + filters.recompra.length + filters.alerta.length + filters.importancia.length > 0
    const loadMore = useCallback(() => void query.fetchNextPage(), [query])

    const openProfile = (item: PortfolioItemDto) => router.push(`/${slug}/clientes/${item.id}`)
    const openLead = can("funnel.view") ? (item: PortfolioItemDto) => router.push(`/${slug}/funil/${item.id}`) : undefined
    const create = can("funnel.create") ? (item: PortfolioItemDto, etapa: LeadStage) => createLead.mutate({ client: item, etapa }) : undefined

    const prefillOf = (item: PortfolioItemDto) => ({ client: { id: item.id, nome: item.razaoSocial }, leadId: item.lead?.id ?? null })
    const newTask = canAgenda ? (item: PortfolioItemDto) => setTask(prefillOf(item)) : undefined
    const checkIn = visits.launch && first?.visitasAtivo ? (item: PortfolioItemDto) => visits.launch!({ client: { id: item.id, nome: item.razaoSocial, localizacao: item.localizacao ?? null } }, item.importancia.nivel) : undefined
    const schedule = canAgenda ? (item: PortfolioItemDto) => setAppointment({ mode: "create", prefill: prefillOf(item) }) : undefined

    const state = query.isLoading ? "loading" : query.isError ? "error" : items.length === 0 ? (hasFilters ? "no-results" : "empty") : "list"

    return (
        <div className="flex flex-col gap-6">
            <PortfolioFilters
                values={filters}
                onChange={setFilters}
                onClear={reset}
                total={total}
                canSeeTeam={first?.podeVerEquipe ?? canSeeTeam}
                members={members.data ?? []}
                riskBand={first?.faixaEmRisco !== false}
                classificadorClasses={classificadorClasses}
                showAlerts={canAgenda}
                showReturnAlert={first?.devolucaoAtiva === true}
                showVisitAlert={first?.visitasAtivo === true}
            />
            <ReturnWarningBanner total={first?.pertoDoBolsao ?? 0} active={filters.alerta.includes("perto_bolsao")} onShow={() => setFilters({ ...filters, alerta: [...new Set([...filters.alerta, "perto_bolsao"])] })} />
            <CadastroTableCard>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={state} {...stateMotion}>
                        {state === "loading" && <CadastroTableSkeleton columns={team ? 5 : 4} rows={8} />}
                        {state === "error" && <ErrorState title="Não foi possível carregar a carteira" onRetry={() => void query.refetch()} />}
                        {state === "no-results" && <EmptyState icon={SearchX} title="Nenhum cliente com esses filtros" actionLabel="Limpar filtros" onAction={reset} />}
                        {state === "empty" &&
                            (team ? (
                                <EmptyState icon={Briefcase} title="Nenhum cliente na equipe" description="Os clientes com vendedor das suas filiais aparecem aqui." />
                            ) : (
                                <EmptyState
                                    icon={Briefcase}
                                    title="Carteira vazia"
                                    description="Os clientes em que você é o vendedor aparecem aqui."
                                    actionLabel={onOpenBolsao ? "Ver o Bolsão" : onRequestMore ? "Pedir mais clientes" : undefined}
                                    onAction={onOpenBolsao ?? onRequestMore}
                                />
                            ))}
                        {state === "list" && (
                            <PortfolioList
                                items={items}
                                showSeller={team}
                                hasMore={Boolean(query.hasNextPage)}
                                isFetchingMore={query.isFetchingNextPage}
                                onLoadMore={loadMore}
                                onOpenProfile={openProfile}
                                onOpenLead={openLead}
                                onCreateLead={create}
                                onSchedule={schedule}
                                onNewTask={newTask}
                                onCheckIn={checkIn}
                            />
                        )}
                    </motion.div>
                </AnimatePresence>
            </CadastroTableCard>
            <TaskFormDialog prefill={task} onOpenChange={(open) => !open && setTask(null)} />
            <AppointmentFormDialog state={appointment} onOpenChange={(open) => !open && setAppointment(null)} />
            {visits.dialogs}
        </div>
    )
}
