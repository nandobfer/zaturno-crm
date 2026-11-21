"use client"

import { useMutation } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { OwnCompanyInput } from "../schemas"

/** "Crie sua empresa" (`POST /api/users/me/company`, ZC-11): a conta do Google cria a própria empresa. */
export function useCompleteCompanySetup() {
    return useMutation({
        mutationFn: async (input: OwnCompanyInput) => unwrapApi((await api.post<ApiResponse<{ companyId: string; slug: string }>>("/users/me/company", input)).data),
    })
}
