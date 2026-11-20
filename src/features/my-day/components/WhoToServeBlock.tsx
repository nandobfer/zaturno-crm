"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { Users } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { ImportanceBadge } from "@/features/client-importance/components/ImportanceBadge"
import { ClientActionsMenu } from "@/features/portfolio/components/ClientActionsMenu"
import { placeText } from "@/features/portfolio/utils/format"
import { AppointmentFormDialog, type AppointmentDialogState } from "@/features/agenda/components/AppointmentFormDialog"
import { TaskFormDialog, type TaskPrefill } from "@/features/tasks/components/TaskFormDialog"
import { useWhoToServe } from "../hooks/useMyDay"
import type { WhoToServeItemDto } from "../types"
import { MyDayBlock } from "./MyDayBlock"
import { ReasonBadges } from "./ReasonBadges"
import { useVisitLauncher } from "@/features/visits/components/useVisitLauncher"

/**
 * "Quem atender hoje" (issue #90): clientes prioritários da carteira com o motivo de cada um. Ações: Abrir a
 * ficha (também clicando na linha), Fazer check-in (Visitas, issue #51), Agendar compromisso e Nova tarefa (com o
 * cliente e o lead preenchidos).
 */
export function WhoToServeBlock() {
    const router = useRouter()
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const query = useWhoToServe()
    const [task, setTask] = useState<TaskPrefill | null>(null)
    const [appointment, setAppointment] = useState<AppointmentDialogState>(null)
    const items = query.data?.itens ?? []
    const total = query.data?.total ?? 0
    const state = query.isLoading ? "loading" : query.isError ? "error" : items.length === 0 ? "empty" : "list"
    const canAgenda = can("agenda.own")
    const prefillOf = (item: WhoToServeItemDto) => ({ client: { id: item.id, nome: item.razaoSocial }, leadId: item.leadId })
    const openProfile = (item: WhoToServeItemDto) => router.push(`/${slug}/clientes/${item.id}`)
    const visits = useVisitLauncher()

    return (
        <>
            <MyDayBlock
                id="quem-atender-hoje"
                title="Quem atender hoje"
                description="Clientes da sua carteira que pedem atenção, com o motivo."
                icon={Users}
                state={state}
                count={total}
                errorTitle="Não foi possível carregar quem atender hoje"
                onRetry={() => void query.refetch()}
                action={
                    <Link href={`/${slug}/carteira`} className="text-xs font-medium text-primary hover:underline">
                        Abrir a Minha carteira
                    </Link>
                }
            >
                <ul className="divide-y" aria-label="Quem atender hoje">
                    <AnimatePresence initial={false}>
                        {items.map((item) => (
                            <motion.li key={item.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" data-testid="who-to-serve-row">
                                <div onClick={() => openProfile(item)} className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 transition-colors hover:bg-muted/50 sm:flex-nowrap">
                                    <button
                                        type="button"
                                        onClick={(event) => {
                                            event.stopPropagation()
                                            openProfile(item)
                                        }}
                                        className="min-w-0 flex-1 basis-48 text-left focus-visible:underline focus-visible:outline-none"
                                    >
                                        <span className="block truncate text-sm font-medium">{item.nomeFantasia || item.razaoSocial}</span>
                                        <span className="block truncate text-xs text-muted-foreground">{placeText(item)}</span>
                                    </button>
                                    <span className="flex min-w-0 flex-[2] flex-wrap items-center gap-1">
                                        <ReasonBadges motivos={item.motivos} />
                                        <ImportanceBadge importancia={item.importancia} />
                                    </span>
                                    <ClientActionsMenu
                                        clientName={item.razaoSocial}
                                        onOpenProfile={() => openProfile(item)}
                                        onSchedule={canAgenda ? () => setAppointment({ mode: "create", prefill: prefillOf(item) }) : undefined}
                                        onNewTask={canAgenda ? () => setTask(prefillOf(item)) : undefined}
                                        onCheckIn={visits.launch && (() => visits.launch!({ client: { id: item.id, nome: item.razaoSocial, localizacao: item.localizacao ?? null } }, item.importancia.nivel))}
                                    />
                                </div>
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
                {total > items.length && (
                    <p className="border-t px-4 py-2 text-xs text-muted-foreground">
                        Mostrando {items.length} de {total}.{" "}
                        <Link href={`/${slug}/carteira`} className="font-medium text-primary hover:underline">
                            Ver todos na Minha carteira
                        </Link>
                    </p>
                )}
            </MyDayBlock>
            <TaskFormDialog prefill={task} onOpenChange={(open) => !open && setTask(null)} />
            <AppointmentFormDialog state={appointment} onOpenChange={(open) => !open && setAppointment(null)} />
            {visits.dialogs}
        </>
    )
}
