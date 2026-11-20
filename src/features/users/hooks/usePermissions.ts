"use client"

import { useMemo } from "react"
import {
    expandPermissions,
    hasAllPermissions,
    hasAnyPermission,
    hasPermission,
    resolveUserRoles,
    toRoleLike,
    WILDCARD,
    type RoleLike,
} from "@nandobfer/perfix"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { useCurrentUser } from "./useCurrentUser"

/**
 * Permissões do usuário logado, no navegador. ISTO É SÓ UX: a decisão de acesso é sempre do
 * servidor (`src/lib/auth/server.ts`). Mesma matemática (`@nandobfer/perfix`) nos dois lados.
 *
 * Durante "visualizar como", o servidor já devolve cargos, permissões e escopos SIMULADOS;
 * `realIsAdministrator` diz se quem está logado pode simular e `simulacao` descreve o alvo.
 */
export function usePermissions() {
    const { data: currentUser, isLoading, error } = useCurrentUser()

    const cargos = useMemo<RoleLike[]>(
        () => (currentUser?.cargos ?? []).map(toRoleLike).filter((cargo) => cargo.ativo !== false),
        [currentUser],
    )
    const effective = useMemo(() => expandPermissions(cargos), [cargos])

    return useMemo(
        () => ({
            userId: currentUser?._id ?? null,
            cargos: resolveUserRoles(cargos),
            effective,
            escoposRestritos: currentUser?.escoposRestritos ?? [],
            isAdministrator: effective.has(WILDCARD),
            realIsAdministrator: currentUser?.realIsAdministrator ?? false,
            simulacao: currentUser?.simulacao ?? null,
            isLoading,
            error,
            can: (key: PermissionKey) => !isLoading && hasPermission(effective, key),
            canAny: (keys: readonly PermissionKey[]) => !isLoading && hasAnyPermission(effective, keys),
            canAll: (keys: readonly PermissionKey[]) => !isLoading && hasAllPermissions(effective, keys),
        }),
        [currentUser, cargos, effective, isLoading, error],
    )
}
