"use client"

import { usePermissions } from "@/features/users/hooks/usePermissions"

/**
 * Acesso às Tarefas e à Agenda na tela: usar as próprias (`agenda.own`) e ver a equipe/repassar
 * (`agenda.team` sem a carteira restrita). O servidor confirma (`podeVerEquipe`) e recusa o resto.
 */
export function useAgendaAccess() {
    const { can, escoposRestritos } = usePermissions()
    const canUse = can("agenda.own")
    const canSeeTeam = canUse && can("agenda.team") && !escoposRestritos.includes("carteira")
    return { canUse, canSeeTeam }
}
