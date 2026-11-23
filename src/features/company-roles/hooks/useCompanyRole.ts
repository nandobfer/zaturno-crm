"use client"

import { useQuery } from "@tanstack/react-query"
import api from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { CompanyRoleDto } from "../types"
import { companyRoleKeys, unwrap } from "./useCompanyRoles"

/** Um perfil desta empresa (ou o perfil do dono, em leitura). */
export function useCompanyRole(id: string | undefined) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: companyRoleKeys.detail(slug, id ?? ""),
        queryFn: async () => unwrap((await api.get<ApiResponse<CompanyRoleDto>>(`/${slug}/roles/${id}`)).data),
        enabled: Boolean(slug && id),
    })
}
