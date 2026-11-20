"use client"

import { useClientVisitSummary } from "../../hooks/useVisits"
import { CheckInButton } from "../CheckInButton"

/** Check-in na ficha do cliente (issue #51), com a localização conhecida para o raio no aparelho. */
export function ClientCheckInButton({ client, nivel }: { client: { id: string; nome: string }; nivel?: string | null }) {
    const summary = useClientVisitSummary(client.id)
    const loc = summary.data?.localizacao
    if (!summary.data?.visitasAtivo) return null
    return <CheckInButton target={{ client: { ...client, localizacao: loc ? { latitude: loc.latitude, longitude: loc.longitude } : null } }} nivel={nivel} />
}
