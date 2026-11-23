"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { companyUserKeys } from "@/features/company-users/hooks/useCompanyUsers"
import { COMPANY_ROLES_EVENT } from "../constants"
import { companyRoleKeys } from "./useCompanyRoles"

/** Tempo real: um perfil da empresa mudou (outra pessoa, nascimento ou sincronização) → lista, detalhe e opções refazem. */
export function useCompanyRolesRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        [COMPANY_ROLES_EVENT]: () => {
            void queryClient.invalidateQueries({ queryKey: companyRoleKeys.all(slug) })
            void queryClient.invalidateQueries({ queryKey: companyUserKeys.options(slug) })
        },
    })
}
