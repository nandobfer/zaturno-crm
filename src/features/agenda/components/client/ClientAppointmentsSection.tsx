"use client"

import { useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarDays, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { listItem } from "@/components/motion/presets"
import { getColor } from "@/lib/constants/color-palette"
import { useAgendaAccess } from "../../hooks/useAgendaAccess"
import { useAgendaRealtime, useAppointments } from "../../hooks/useAppointments"
import { hourLabel, shortDay } from "../../utils/format"
import { AppointmentDetailsDialog } from "../AppointmentDetailsDialog"
import { AppointmentFormDialog, type AppointmentDialogState } from "../AppointmentFormDialog"

interface ClientAppointmentsSectionProps {
    slug: string
    client: { id: string; nome: string }
    leadId: string | null
}

/** Bloco "Compromissos" da ficha do cliente (issue #89): os próximos que a pessoa vê e "Agendar". */
export function ClientAppointmentsSection({ slug, client, leadId }: ClientAppointmentsSectionProps) {
    const { canSeeTeam } = useAgendaAccess()
    const query = useAppointments({ visao: canSeeTeam ? "equipe" : "minha", vendedor: [], clientId: client.id, proximos: true })
    const [dialog, setDialog] = useState<AppointmentDialogState>(null)
    const [detailsId, setDetailsId] = useState<string | null>(null)
    useAgendaRealtime()
    const items = query.data?.items ?? []
    const details = detailsId ? (items.find((item) => item.id === detailsId) ?? null) : null

    return (
        <section aria-labelledby="compromissos-cliente-title" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
                <h3 id="compromissos-cliente-title" className="flex items-center gap-2 text-sm font-semibold">
                    <CalendarDays className="h-4 w-4 text-primary" aria-hidden /> Compromissos
                </h3>
                <Button type="button" size="sm" variant="outline" onClick={() => setDialog({ mode: "create", prefill: { client, leadId } })}>
                    <Plus className="mr-1 h-3.5 w-3.5" aria-hidden /> Agendar
                </Button>
            </div>
            {query.isLoading ? (
                <Skeleton className="h-16 w-full" />
            ) : query.isError ? (
                <p className="text-sm text-muted-foreground">
                    Não foi possível carregar os compromissos.{" "}
                    <button type="button" className="underline" onClick={() => void query.refetch()}>
                        Tentar novamente
                    </button>
                </p>
            ) : items.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nada agendado.</p>
            ) : (
                <ul className="divide-y" aria-label="Próximos compromissos">
                    <AnimatePresence initial={false}>
                        {items.slice(0, 5).map((item) => (
                            <motion.li key={item.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit">
                                <button type="button" onClick={() => setDetailsId(item.id)} className="flex w-full items-center gap-2 py-2 text-left hover:bg-muted/40">
                                    <span className="h-6 w-1 shrink-0 rounded-full" style={{ backgroundColor: getColor(item.cor).hex }} aria-hidden />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm">{item.tipoNome}</span>
                                        <span className="block truncate text-xs text-muted-foreground">
                                            {shortDay(item.data)}, {hourLabel(item.inicio)}–{hourLabel(item.fim)}
                                            {canSeeTeam && item.responsavelNome ? ` · ${item.responsavelNome}` : ""}
                                        </span>
                                    </span>
                                </button>
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            <Link href={`/${slug}/agenda`} className="inline-block text-xs font-medium text-primary hover:underline">
                Abrir a Agenda
            </Link>
            <AppointmentDetailsDialog item={details} onOpenChange={(open) => !open && setDetailsId(null)} onEdit={(item) => setDialog({ mode: "edit", item })} />
            <AppointmentFormDialog state={dialog} onOpenChange={(open) => !open && setDialog(null)} />
        </section>
    )
}
