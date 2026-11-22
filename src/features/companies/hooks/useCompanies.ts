"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import api, { apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { BranchInput, CompanyInput, CompanyUpdate, CoverFocus, OwnCompanyUpdate, RegionInput } from "../schemas"
import type { BranchDto, CompanyDto, CompanyListItemDto, RegionDto } from "../types"
import { companyPlanKeys } from "@/features/company-plan/hooks/company-plan-keys"
import { companyDirectoryKeys } from "./useCompanyDirectory"
import type { PlanTotalUsageDto } from "@/features/company-plan/types"

export const companyKeys = {
    all: ["companies"] as const,
    detail: (id: string) => ["companies", id] as const,
    branches: (id: string) => ["companies", id, "branches"] as const,
    regions: (id: string) => ["companies", id, "regions"] as const,
    own: (slug: string) => ["own-company", slug] as const,
}

/**
 * Onde a tela fala com a empresa: a Administração usa `/companies/{id}` (`companies.*`/`branches.*`); a própria
 * empresa, em Cadastros › Empresa (ZC-17), usa `/{slug}/company` (`company.*`), com a empresa sempre a do slug.
 * `cacheId` separa o cache de filiais e regionais: o id na Administração, o slug na empresa (quem só edita filiais
 * não lê o cadastro e, portanto, não sabe o id).
 */
export interface CompanyApiTarget {
    cacheId: string
    apiBase: string
}

export const adminCompanyTarget = (companyId: string): CompanyApiTarget => ({ cacheId: companyId, apiBase: `/companies/${companyId}` })
export const ownCompanyTarget = (slug: string): CompanyApiTarget => ({ cacheId: `slug:${slug}`, apiBase: `/${slug}/company` })

function unwrap<T>(data: ApiResponse<T>): T {
    if (data.data === undefined) throw new Error(data.error ?? "Resposta inválida")
    return data.data
}

/** Cadastro de todas as empresas (`companies.view`). `enabled: false` para quem não pode ver (hub do início). */
export function useCompanies(options: { enabled?: boolean } = {}) {
    return useQuery({ queryKey: companyKeys.all, enabled: options.enabled ?? true, queryFn: async () => unwrap((await api.get<ApiResponse<CompanyListItemDto[]>>("/companies")).data) })
}

export function useCompany(id: string | null) {
    return useQuery({
        queryKey: companyKeys.detail(id ?? ""),
        queryFn: async () => unwrap((await api.get<ApiResponse<CompanyDto>>(`/companies/${id}`)).data),
        enabled: !!id,
    })
}

export function useSaveCompany(id: string | null) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: CompanyInput | CompanyUpdate) =>
            unwrap(
                id
                    ? (await api.patch<ApiResponse<CompanyDto>>(`/companies/${id}`, input)).data
                    : (await api.post<ApiResponse<CompanyDto>>("/companies", input)).data,
            ),
        onSuccess: (company) => {
            queryClient.setQueryData(companyKeys.detail(company.id), company)
            void queryClient.invalidateQueries({ queryKey: companyKeys.all })
            void queryClient.invalidateQueries({ queryKey: ["current-user"] })
            toast.success(id ? "Empresa atualizada" : "Empresa criada")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a empresa")),
    })
}

/** Cadastro da PRÓPRIA empresa (ZC-17, `/{slug}/empresa`): `company.data.view`; a empresa é a do slug. */
export function useOwnCompany(slug: string, enabled = true) {
    return useQuery({
        queryKey: companyKeys.own(slug),
        queryFn: async () => unwrap((await api.get<ApiResponse<CompanyDto>>(`/${slug}/company`)).data),
        enabled: enabled && Boolean(slug),
    })
}

/**
 * Dados gerais ou tema da própria empresa. Trocou o identificador: o cache do endereço antigo NÃO é removido aqui — a
 * tela ainda o observa até navegar, e removê-lo refaria `GET /{antigo}/company` (404). Sem observador, ele expira.
 */
export function useSaveOwnCompany(slug: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: OwnCompanyUpdate) => unwrap((await api.patch<ApiResponse<CompanyDto>>(`/${slug}/company`, input)).data),
        onSuccess: (company) => {
            applySavedCompany(queryClient, company)
            toast.success("Empresa atualizada")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a empresa")),
    })
}

export function useUploadCompanyLogo(target: CompanyApiTarget) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (file: File) => {
            const form = new FormData()
            form.append("file", file)
            return unwrap((await api.post<ApiResponse<CompanyDto>>(`${target.apiBase}/logo`, form, { headers: { "Content-Type": "multipart/form-data" } })).data)
        },
        onSuccess: (company) => {
            applySavedCompany(queryClient, company)
            toast.success("Logo atualizado")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível enviar o logo")),
    })
}

function applySavedCompany(queryClient: ReturnType<typeof useQueryClient>, company: CompanyDto) {
    queryClient.setQueryData(companyKeys.detail(company.id), company)
    queryClient.setQueryData(companyKeys.own(company.slug), company)
    void queryClient.invalidateQueries({ queryKey: companyKeys.all })
    void queryClient.invalidateQueries({ queryKey: ["current-user"] })
}

type CoverAction = { kind: "upload"; file: File; focus: CoverFocus } | { kind: "focus"; focus: CoverFocus } | { kind: "remove" }

const COVER_SUCCESS: Record<CoverAction["kind"], string> = { upload: "Capa atualizada", focus: "Enquadramento salvo", remove: "Capa removida" }

/** Capa do cartão do hub (#189): enviar com o enquadramento, reenquadrar ou remover. */
export function useCompanyCover(target: CompanyApiTarget) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (action: CoverAction) => {
            const url = `${target.apiBase}/cover`
            if (action.kind === "remove") return unwrap((await api.delete<ApiResponse<CompanyDto>>(url)).data)
            if (action.kind === "focus") return unwrap((await api.patch<ApiResponse<CompanyDto>>(url, action.focus)).data)
            const form = new FormData()
            form.append("file", action.file)
            form.append("focoX", String(action.focus.focoX))
            form.append("focoY", String(action.focus.focoY))
            return unwrap((await api.post<ApiResponse<CompanyDto>>(url, form, { headers: { "Content-Type": "multipart/form-data" } })).data)
        },
        onSuccess: (company, action) => {
            applySavedCompany(queryClient, company)
            toast.success(COVER_SUCCESS[action.kind])
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a capa")),
    })
}

export function useBranches(target: CompanyApiTarget | null) {
    return useQuery({
        queryKey: companyKeys.branches(target?.cacheId ?? ""),
        queryFn: async () => unwrap((await api.get<ApiResponse<BranchDto[]>>(`${target!.apiBase}/branches`)).data),
        enabled: !!target,
    })
}

export function useSaveBranch(target: CompanyApiTarget) {
    const queryClient = useQueryClient()
    const { cacheId: companyId, apiBase } = target
    return useMutation({
        mutationFn: async ({ id, input }: { id: string | null; input: Partial<BranchInput> }) =>
            unwrap(
                id
                    ? (await api.patch<ApiResponse<BranchDto>>(`${apiBase}/branches/${id}`, input)).data
                    : (await api.post<ApiResponse<BranchDto>>(`${apiBase}/branches`, input)).data,
            ),
        onSuccess: (_branch, variables) => {
            void queryClient.invalidateQueries({ queryKey: companyKeys.branches(companyId) })
            void queryClient.invalidateQueries({ queryKey: companyKeys.all })
            void queryClient.invalidateQueries({ queryKey: companyKeys.regions(companyId) })
            // Filiais ativas ocupam vaga do plano (indicador da aba Filiais e Meu plano).
            void queryClient.invalidateQueries({ queryKey: companyPlanKeys.all })
            // Filtros e seletores do CRM (`/{slug}/branches`, resumo e membros) não podem ficar com a lista antiga.
            void queryClient.invalidateQueries({ queryKey: companyDirectoryKeys.all })
            toast.success(variables.id ? "Filial atualizada" : "Filial criada")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a filial")),
    })
}

export function useRegions(target: CompanyApiTarget | null) {
    return useQuery({
        queryKey: companyKeys.regions(target?.cacheId ?? ""),
        queryFn: async () => unwrap((await api.get<ApiResponse<RegionDto[]>>(`${target!.apiBase}/regions`)).data),
        enabled: !!target,
    })
}

export function useSaveRegion(target: CompanyApiTarget) {
    const queryClient = useQueryClient()
    const { cacheId: companyId, apiBase } = target
    return useMutation({
        mutationFn: async ({ id, input }: { id: string | null; input: Partial<RegionInput> }) =>
            unwrap(
                id
                    ? (await api.patch<ApiResponse<RegionDto>>(`${apiBase}/regions/${id}`, input)).data
                    : (await api.post<ApiResponse<RegionDto>>(`${apiBase}/regions`, input)).data,
            ),
        onSuccess: (_region, variables) => {
            void queryClient.invalidateQueries({ queryKey: companyKeys.regions(companyId) })
            // O nome da regional aparece na lista de filiais e nos seletores do CRM.
            void queryClient.invalidateQueries({ queryKey: companyKeys.branches(companyId) })
            void queryClient.invalidateQueries({ queryKey: companyDirectoryKeys.all })
            toast.success(variables.id ? "Regional atualizada" : "Regional criada")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a regional")),
    })
}

/** Filiais ativas / limite do plano da empresa da rota (aba Filiais de Cadastros › Empresa). */
export function useOwnBranchUsage(slug: string, enabled = true) {
    return useQuery({
        queryKey: companyPlanKeys.branchUsage(slug),
        enabled: enabled && Boolean(slug),
        queryFn: async () => unwrap((await api.get<ApiResponse<PlanTotalUsageDto>>(`/${slug}/company/branches/usage`)).data),
    })
}
