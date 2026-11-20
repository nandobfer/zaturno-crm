"use client"

import { useState, type ReactNode } from "react"
import { useActiveVisit } from "../hooks/useVisitActions"
import { useCanCheckIn } from "../hooks/useVisits"
import { CheckInDialog, type CheckInTarget } from "./CheckInDialog"
import { CheckOutDialog } from "./CheckOutDialog"
import type { CheckOutTarget } from "./CheckOutForm"

/**
 * Abre o check-in de um cliente (issue #51) — ou o check-out, se a visita em andamento já é dele. Usado pelo botão
 * de check-in e pelos menus "…" da Minha carteira e do Meu dia. `launch` é `undefined` sem permissão ou com Visitas
 * desligado (o item de menu some).
 */
export function useVisitLauncher(): { launch?: (target: CheckInTarget, nivel?: string | null) => void; isHere: (clientId: string) => boolean; dialogs: ReactNode } {
    const allowed = useCanCheckIn()
    const { visit } = useActiveVisit()
    const [checkIn, setCheckIn] = useState<CheckInTarget | null>(null)
    const [checkOut, setCheckOut] = useState<CheckOutTarget | null>(null)
    const launch = (target: CheckInTarget, nivel?: string | null) => {
        if (visit && visit.clientId === target.client.id) setCheckOut({ id: visit.id, clientId: visit.clientId, clientNome: visit.clientNome, pendente: visit.pendente, nivel })
        else setCheckIn(target)
    }
    const dialogs = (
        <>
            <CheckInDialog target={checkIn} onOpenChange={(open) => !open && setCheckIn(null)} />
            <CheckOutDialog target={checkOut} onOpenChange={(open) => !open && setCheckOut(null)} />
        </>
    )
    return { launch: allowed ? launch : undefined, isHere: (clientId) => Boolean(visit && visit.clientId === clientId), dialogs }
}
