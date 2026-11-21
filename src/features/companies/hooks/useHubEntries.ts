"use client"

import { useMemo } from "react"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { senderRoleName } from "@/features/conversations/utils/sender-profile"
import type { MeCompany } from "@/features/users/types"
import { buildHubEntries, type HubMode } from "../utils/company-hub"
import { useCompanies } from "./useCompanies"

/**
 * Dados do hub (#12). No início, os CRMs vêm com a página e o cadastro só é buscado para quem tem
 * `companies.view` (os dados administrativos aparecem quando chegam). Na administração, a lista é o cadastro
 * inteiro e os CRMs acessíveis vêm do usuário atual. `canEdit` libera "Nova empresa" e "Editar".
 */
export function useHubEntries(mode: HubMode, serverCompanies: readonly MeCompany[] | undefined, serverCargo: string | null | undefined) {
    const { can } = usePermissions()
    const { data: me, isLoading: meLoading } = useCurrentUser()
    const canView = can("companies.view")
    const registry = useCompanies({ enabled: mode === "admin" || canView })
    const accessible = useMemo(() => serverCompanies ?? me?.empresas ?? [], [serverCompanies, me])
    const entries = useMemo(
        () => buildHubEntries(mode, accessible, mode === "admin" || canView ? (registry.data ?? null) : null),
        [mode, accessible, canView, registry.data],
    )
    const cargo = serverCargo !== undefined ? serverCargo : senderRoleName(me?.cargos ?? [])

    return {
        entries,
        accessible,
        cargo,
        canView,
        canEdit: can("companies.edit"),
        /** Total do cadastro (para o vazio do início saber se há empresas sem acesso). */
        registryCount: registry.data?.length ?? null,
        isLoading:
            mode === "admin"
                ? registry.isLoading || (serverCompanies === undefined && meLoading)
                : // Início sem nenhum CRM: espera o cadastro para o vazio saber se há empresas fora do acesso.
                  canView && accessible.length === 0 && registry.isLoading,
        isError: mode === "admin" && registry.isError,
        refetch: () => void registry.refetch(),
    }
}
