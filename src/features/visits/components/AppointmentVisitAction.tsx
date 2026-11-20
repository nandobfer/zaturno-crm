"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Eye } from "lucide-react"
import { Button } from "@/components/ui/button"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { AppointmentDto } from "@/features/agenda/types"
import { useVisitOutbox } from "../offline/useVisitOutbox"
import { useVisit, useVisitConfig } from "../hooks/useVisits"
import { CheckInButton } from "./CheckInButton"
import { PendingSyncBadge, VisitStatusBadge } from "./VisitBadges"
import { VisitDetailsDialog } from "./VisitDetailsDialog"

const swap = { initial: { opacity: 0, scale: 0.96 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.96 }, transition: { duration: 0.18 } }

type Mode = "checkin" | "late" | "closed" | "pending"

/**
 * Ação do compromisso do tipo Visita (issue #51), no detalhe da Agenda e em "Compromissos de hoje": Check-in na
 * visita planejada (Check-out quando ela está em andamento, pelo `CheckInButton`); visita encerrada mostra o selo
 * do status e "Ver visita", sem novo check-in. "Não realizada" só aceita o check-in atrasado com a opção da
 * empresa ligada (senão, reagendar). Check-in ou check-out deste compromisso guardado no aparelho mostra
 * "Aguardando envio".
 */
export function AppointmentVisitAction({ item }: { item: Pick<AppointmentDto, "id" | "clientId" | "clientNome" | "visita"> }) {
    const config = useVisitConfig()
    const outbox = useVisitOutbox()
    const { can } = usePermissions()
    const [detailsId, setDetailsId] = useState<string | null>(null)
    const details = useVisit(detailsId)
    const visit = item.visita

    const checkinItem = outbox.find((entry) => entry.kind === "checkin" && entry.body.appointmentId === item.id)
    const visitIds = new Set([visit?.id, checkinItem?.visitId].filter(Boolean))
    const checkoutPending = outbox.some((entry) => entry.kind === "checkout" && visitIds.has(entry.visitId))

    const status = visit?.status ?? "planejada"
    const mode: Mode = checkoutPending
        ? "pending"
        : checkinItem || status === "planejada" || status === "em_andamento"
          ? "checkin"
          : status === "nao_realizada" && config.data?.checkinAtrasado
            ? "late"
            : "closed"
    const target = { client: { id: item.clientId, nome: item.clientNome }, appointmentId: item.id }
    const canView = can("visits.view") && Boolean(visit)

    return (
        <>
            <AnimatePresence mode="wait" initial={false}>
                <motion.span key={mode} {...swap} className="inline-flex shrink-0 items-center gap-2" data-testid={`appointment-visit-${mode}`}>
                    {mode === "pending" && <PendingSyncBadge show />}
                    {mode === "checkin" && (
                        <>
                            {checkinItem && <PendingSyncBadge show />}
                            <CheckInButton target={target} />
                        </>
                    )}
                    {(mode === "late" || mode === "closed") && visit && <VisitStatusBadge status={visit.status} />}
                    {mode === "late" && <CheckInButton target={target} />}
                    {mode === "closed" && canView && (
                        <Button type="button" variant="ghost" size="sm" onClick={() => setDetailsId(visit!.id)}>
                            <Eye className="mr-1.5 h-4 w-4" aria-hidden /> Ver visita
                        </Button>
                    )}
                </motion.span>
            </AnimatePresence>
            <VisitDetailsDialog visit={detailsId ? (details.data ?? null) : null} onOpenChange={(open) => !open && setDetailsId(null)} />
        </>
    )
}
