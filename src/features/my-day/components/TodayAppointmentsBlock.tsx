"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarDays } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { getColor } from "@/lib/constants/color-palette"
import { cn } from "@/lib/utils"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useAppointments } from "@/features/agenda/hooks/useAppointments"
import { hourLabel } from "@/features/agenda/utils/format"
import { AppointmentDetailsDialog } from "@/features/agenda/components/AppointmentDetailsDialog"
import { AppointmentFormDialog, type AppointmentDialogState } from "@/features/agenda/components/AppointmentFormDialog"
import type { AppointmentDto } from "@/features/agenda/types"
import { MyDayBlock } from "./MyDayBlock"
import { AppointmentVisitAction } from "@/features/visits/components/AppointmentVisitAction"

const inProgress = (item: AppointmentDto, now: number) => new Date(item.inicioEm).getTime() <= now && now < new Date(item.fimEm).getTime()

/**
 * "Compromissos de hoje" (issue #90): os da pessoa, em ordem de horário; o que está acontecendo fica em destaque.
 * Compromisso do tipo Visita ganha o Check-in (issue #51).
 */
export function TodayAppointmentsBlock({ today }: { today: string }) {
    const slug = useCompanySlug()
    const query = useAppointments({ visao: "minha", vendedor: [], de: today, ate: today })
    const [detailsId, setDetailsId] = useState<string | null>(null)
    const [dialog, setDialog] = useState<AppointmentDialogState>(null)
    // Relógio do destaque "Agora", atualizado a cada minuto.
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60_000)
        return () => clearInterval(timer)
    }, [])
    const items = [...(query.data?.items ?? [])].sort((a, b) => a.inicioEm.localeCompare(b.inicioEm))
    const details = detailsId ? (items.find((item) => item.id === detailsId) ?? null) : null
    const state = query.isLoading ? "loading" : query.isError ? "error" : items.length === 0 ? "empty" : "list"

    return (
        <>
        <MyDayBlock
            id="compromissos-hoje"
            title="Compromissos de hoje"
            description="Em ordem de horário."
            icon={CalendarDays}
            state={state}
            count={items.length}
            errorTitle="Não foi possível carregar os compromissos"
            onRetry={() => void query.refetch()}
            action={
                <Link href={`/${slug}/agenda`} className="text-xs font-medium text-primary hover:underline">
                    Abrir a Agenda
                </Link>
            }
        >
            <ul className="divide-y" aria-label="Compromissos de hoje">
                <AnimatePresence initial={false}>
                    {items.map((item) => {
                        const live = inProgress(item, now)
                        return (
                            <motion.li key={item.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" data-testid="my-day-appointment" className={cn("flex items-center gap-2 pr-3", live && "bg-primary/5")}>
                                <button type="button" onClick={() => setDetailsId(item.id)} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/50">
                                    <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{hourLabel(item.inicio)}</span>
                                    <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: getColor(item.cor).hex }} aria-hidden />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-medium">{item.clientNome}</span>
                                        <span className="block truncate text-xs text-muted-foreground">
                                            {item.tipoNome} · {hourLabel(item.inicio)}–{hourLabel(item.fim)}
                                        </span>
                                    </span>
                                    {live && <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">Agora</span>}
                                </button>
                                {/* Visita planejada (issue #51): o check-in sai do próprio compromisso. */}
                                {item.tipo === "visita" && <AppointmentVisitAction item={item} />}
                            </motion.li>
                        )
                    })}
                </AnimatePresence>
            </ul>
        </MyDayBlock>
        <AppointmentDetailsDialog item={details} onOpenChange={(open) => !open && setDetailsId(null)} onEdit={(item) => setDialog({ mode: "edit", item })} />
        <AppointmentFormDialog state={dialog} onOpenChange={(open) => !open && setDialog(null)} />
        </>
    )
}
