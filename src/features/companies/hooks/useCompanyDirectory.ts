"use client"

import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "./useCompanySlug"

/** Filiais e membros da empresa da rota — alimentam filtros e seletores das telas de dados. */

export interface CompanyBranchOption {
    id: string
    codigo: string
    nome: string
    cidade: string
    uf: string
    regionalId: string | null
    regional: string | null
    /** Endereço e coordenadas (localização da filial no atendimento). */
    endereco: string
    latitude: number | null
    longitude: number | null
}

export interface CompanyMemberOption {
    id: string
    nome: string
    filiais: string[]
}

/** `transfer`: destino da troca de filial do cliente (todas as ativas, com `clients.branch.edit`). */
export type BranchView = "clients" | "funnel" | "conversations" | "campaigns" | "offers" | "dashboard" | "transfer" | "quotes" | "portfolios"

export const companyDirectoryKeys = {
    /** Prefixo de tudo acima: gravar filial/regional (Cadastros › Empresa ou Administração) invalida filtros e seletores. */
    all: ["company"] as const,
    branches: (slug: string, para: BranchView) => ["company", slug, "branches", para] as const,
    branchSummary: (slug: string) => ["company", slug, "branches", "summary"] as const,
    members: (slug: string) => ["company", slug, "members"] as const,
}

function unwrap<T>(response: ApiResponse<T>): T {
    if (!response.success || response.data === undefined) throw new Error(response.error ?? "Resposta inválida")
    return response.data
}

/** Filiais ativas VISÍVEIS no escopo do usuário para o recurso informado. */
export function useCompanyBranches(para: BranchView = "clients") {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: companyDirectoryKeys.branches(slug, para),
        queryFn: async () => unwrap((await api.get<ApiResponse<CompanyBranchOption[]>>(`/${slug}/branches`, { params: { para } })).data),
        enabled: Boolean(slug),
        staleTime: 5 * 60_000,
    })
}

/** Se a empresa possui filiais ativas (sem filiais, formulários escondem o campo Filial). */
export function useCompanyHasBranches() {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: companyDirectoryKeys.branchSummary(slug),
        queryFn: async () => unwrap((await api.get<ApiResponse<{ possuiFiliais: boolean }>>(`/${slug}/branches/summary`)).data).possuiFiliais,
        enabled: Boolean(slug),
        staleTime: 5 * 60_000,
    })
}

export function useCompanyMembers(enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: companyDirectoryKeys.members(slug),
        queryFn: async () => unwrap((await api.get<ApiResponse<CompanyMemberOption[]>>(`/${slug}/members`)).data),
        enabled: Boolean(slug) && enabled,
        staleTime: 60_000,
    })
}
