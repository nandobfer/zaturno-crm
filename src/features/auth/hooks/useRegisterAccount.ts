"use client"

import { useMutation } from "@tanstack/react-query"
import api from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { SignUpInput } from "../schemas"

/** Autocadastro (`POST /api/auth/register`). */
export function useRegisterAccount() {
    return useMutation({
        mutationFn: async (input: SignUpInput) => (await api.post<ApiResponse<{ id: string; email: string }>>("/auth/register", input)).data,
    })
}
