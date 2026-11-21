"use client"

import { useMutation } from "@tanstack/react-query"
import api from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { SignUpWithCompanyInput } from "../schemas"

/** Autocadastro com a empresa (`POST /api/auth/register`, ZC-11). */
export function useRegisterAccount() {
    return useMutation({
        mutationFn: async (input: SignUpWithCompanyInput) => (await api.post<ApiResponse<{ id: string; email: string; companyId: string; slug: string }>>("/auth/register", input)).data,
    })
}
