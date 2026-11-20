"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarDays, Plus } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Skeleton } from "@/components/ui/skeleton"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useAgendaAccess } from "../hooks/useAgendaAccess"
import { useAgendaUrlState } from "../hooks/useAgendaUrlState"
import { useAgendaRealtime, useAppointments } from "../hooks/useAppointments"
import { useRescheduleAppointment } from "../hooks/useAppointmentMutations"
import { useAppointmentTypesRealtime } from "../hooks/useAppointmentTypes"
import type { AppointmentDto } from "../types"
import { AgendaMobileList } from "./AgendaMobileList"
import { AgendaTimeGrid } from "./AgendaTimeGrid"
import { AgendaToolbar } from "./AgendaToolbar"
import { AppointmentDetailsDialog } from "./AppointmentDetailsDialog"
import { AppointmentFormDialog, type AppointmentDialogState } from "./AppointmentFormDialog"

const stateMotion = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

/**
 * Tela Agenda (issue #89, menu Vendas): visões Dia e Semana (no celular, uma lista), Minha / Da equipe
 * e por vendedor. Arrastar reagenda com resposta otimista; se falhar, o compromisso volta ao lugar com
 * o aviso "Não foi possível reagendar. Tente de novo.".
 */
export function AgendaView() {
    const { canSeeTeam } = useAgendaAccess()
    const { state, setState } = useAgendaUrlState(canSeeTeam)
    const members = useCompanyMembers(canSeeTeam)
    const query = useAppointments({ visao: state.visao, vendedor: state.vendedor, de: state.days[0], ate: state.days[state.days.length - 1] })
    const reschedule = useRescheduleAppointment()
    const [dialog, setDialog] = useState<AppointmentDialogState>(null)
    const [detailsId, setDetailsId] = useState<string | null>(null)
    useAgendaRealtime()
    useAppointmentTypesRealtime()

    const items = query.data?.items ?? []
    // Sempre a versão em cache (reflete repasse e reagendamento otimistas).
    const details = detailsId ? (items.find((item) => item.id === detailsId) ?? null) : null
    const openDetails = (item: AppointmentDto) => setDetailsId(item.id)
    const team = state.visao === "equipe"
    const status = query.isLoading ? "loading" : query.isError ? "error" : "ready"
    const viewKey = `${state.modo}-${state.days[0]}-${state.visao}`

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.agenda} description="Seus compromissos com os clientes, por dia ou por semana." actionLabel="Agendar compromisso" actionIcon={<Plus className="h-4 w-4" aria-hidden />} onAction={() => setDialog({ mode: "create", prefill: { data: state.day } })} />
            <AgendaToolbar state={state} onChange={setState} canSeeTeam={query.data?.podeVerEquipe ?? canSeeTeam} members={members.data ?? []} />
            <div className="rounded-md border bg-card">
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={status === "ready" ? viewKey : status} {...stateMotion}>
                        {status === "loading" && (
                            <div className="space-y-2 p-4" aria-busy="true" aria-label="Carregando a agenda">
                                <Skeleton className="h-8 w-full" />
                                <Skeleton className="h-96 w-full" />
                            </div>
                        )}
                        {status === "error" && <ErrorState title="Não foi possível carregar a agenda" onRetry={() => void query.refetch()} />}
                        {status === "ready" && (
                            <>
                                <div className="hidden md:block">
                                    <AgendaTimeGrid
                                        days={state.days}
                                        today={state.today}
                                        items={items}
                                        showResponsible={team}
                                        onOpen={openDetails}
                                        onCreateAt={(data, inicio) => setDialog({ mode: "create", prefill: { data, inicio } })}
                                        onReschedule={(item, slot) => reschedule.mutate({ item, data: slot })}
                                    />
                                </div>
                                <div className="p-3 md:hidden">
                                    {items.length ? (
                                        <AgendaMobileList days={state.days} today={state.today} items={items} showResponsible={team} onOpen={openDetails} />
                                    ) : (
                                        <EmptyState icon={CalendarDays} title="Nada agendado" description={state.modo === "dia" ? "Nenhum compromisso neste dia." : "Nenhum compromisso nesta semana."} actionLabel="Agendar compromisso" onAction={() => setDialog({ mode: "create", prefill: { data: state.day } })} />
                                    )}
                                </div>
                            </>
                        )}
                    </motion.div>
                </AnimatePresence>
            </div>
            <AppointmentDetailsDialog item={details} onOpenChange={(open) => !open && setDetailsId(null)} onEdit={(item) => setDialog({ mode: "edit", item })} />
            <AppointmentFormDialog state={dialog} onOpenChange={(open) => !open && setDialog(null)} />
        </div>
    )
}
