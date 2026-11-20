"use client"

import { LogOut, MapPinCheck } from "lucide-react"
import { Button, type ButtonProps } from "@/components/ui/button"
import type { CheckInTarget } from "./CheckInDialog"
import { useClientVisitSummary } from "../hooks/useVisits"
import { useVisitLauncher } from "./useVisitLauncher"

interface CheckInButtonProps extends Pick<ButtonProps, "size" | "variant" | "className"> {
    target: CheckInTarget
    nivel?: string | null
}

/**
 * Botão único de check-in (issue #51) usado no compromisso de visita, no Meu dia e na ficha. Só aparece com
 * Visitas ligado e `visits.checkin`. Se a visita em andamento é deste cliente, vira "Check-out".
 */
export function CheckInButton({ target, nivel, size = "sm", variant = "outline", className }: CheckInButtonProps) {
    const { launch, isHere, dialogs } = useVisitLauncher()
    // Compromisso da Agenda/Meu dia não traz a localização do cliente: busca já ao mostrar o botão (com
    // internet), e o cache vale para o raio no aparelho se a conexão cair antes do check-in.
    useClientVisitSummary(target.client.id, Boolean(launch) && target.client.localizacao === undefined)
    if (!launch) return null
    const here = isHere(target.client.id)
    return (
        <>
            <Button type="button" size={size} variant={here ? "default" : variant} className={className} onClick={() => launch(target, nivel)}>
                {here ? <LogOut className="mr-1.5 h-4 w-4" aria-hidden /> : <MapPinCheck className="mr-1.5 h-4 w-4" aria-hidden />}
                {here ? "Check-out" : "Check-in"}
            </Button>
            {dialogs}
        </>
    )
}
