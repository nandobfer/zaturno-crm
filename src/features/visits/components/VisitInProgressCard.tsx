"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { LogOut, MapPinned } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useActiveVisit } from "../hooks/useVisitActions"
import { useCanCheckIn } from "../hooks/useVisits"
import { durationLabel, visitDurationMinutes } from "../utils/visit-format"
import { CheckOutDialog } from "./CheckOutDialog"
import type { CheckOutTarget } from "./CheckOutForm"
import { PendingSyncBadge } from "./VisitBadges"

const hourOf = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(iso))

/** Destaque do Meu dia (issue #51): a visita em andamento, com o tempo correndo e o Check-out. */
export function VisitInProgressCard() {
    const slug = useCompanySlug()
    const allowed = useCanCheckIn()
    const { visit, pendingCheckouts } = useActiveVisit()
    const [target, setTarget] = useState<CheckOutTarget | null>(null)
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 30_000)
        return () => clearInterval(timer)
    }, [])
    const show = allowed && visit !== null

    return (
        <>
            <AnimatePresence initial={false}>
                {show && visit && (
                    <motion.section
                        key={visit.id}
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8, height: 0 }}
                        transition={{ duration: 0.22 }}
                        aria-label="Visita em andamento"
                        data-testid="visit-in-progress"
                        className="flex flex-wrap items-center gap-3 rounded-md border border-primary/40 bg-primary/5 p-4"
                    >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <MapPinned className="h-5 w-5" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
                                Visita em andamento <PendingSyncBadge show={visit.pendente} />
                            </p>
                            <p className="truncate text-sm font-semibold">{visit.clientNome}</p>
                            <p className="text-xs text-muted-foreground">
                                Check-in às {hourOf(visit.checkinEm)} · há {durationLabel(visitDurationMinutes(visit.checkinEm, new Date(now)))}
                            </p>
                        </div>
                        <Button type="button" onClick={() => setTarget({ id: visit.id, clientId: visit.clientId, clientNome: visit.clientNome, pendente: visit.pendente })}>
                            <LogOut className="mr-1.5 h-4 w-4" aria-hidden /> Check-out
                        </Button>
                    </motion.section>
                )}
            </AnimatePresence>
            <AnimatePresence initial={false}>
                {pendingCheckouts.length > 0 && (
                    <motion.p key="pending" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <PendingSyncBadge show />
                        {pendingCheckouts.length === 1 ? `Check-out em ${pendingCheckouts[0]!.clientNome} guardado no aparelho.` : `${pendingCheckouts.length} check-outs guardados no aparelho.`}
                        <Link href={`/${slug}/visitas`} className="font-medium text-primary hover:underline">
                            Ver as visitas
                        </Link>
                    </motion.p>
                )}
            </AnimatePresence>
            <CheckOutDialog target={target} onOpenChange={(open) => !open && setTarget(null)} />
        </>
    )
}
