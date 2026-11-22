"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import api, { apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import type { BranchInput, CompanyInput, CompanyUpdate, CoverFocus, OwnCompanyInput, RegionInput } from "../schemas"
import type { BranchDto, CompanyDto, CompanyListItemDto, RegionDto } from "../types"

export const companyKeys = {
    all: ["companies"] as const,
    detail: (id: string) => ["companies", id] as const,
    branches: (id: string) => ["companies", id, "branches"] as const,
    regions: (id: string) => ["companies", id, "regions"] as const,
}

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
export function useOwnCompany(slug: string) {
    return useQuery({
        queryKey: ["own-company", slug] as const,
        queryFn: async () => unwrap((await api.get<ApiResponse<CompanyDto>>(`/${slug}/company`)).data),
        enabled: Boolean(slug),
    })
}

export function useSaveOwnCompany(slug: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: OwnCompanyInput) => unwrap((await api.patch<ApiResponse<CompanyDto>>(`/${slug}/company`, input)).data),
        onSuccess: (company) => {
            queryClient.setQueryData(["own-company", company.slug], company)
            applySavedCompany(queryClient, company)
            toast.success("Empresa atualizada")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a empresa")),
    })
}

export function useUploadCompanyLogo(id: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (file: File) => {
            const form = new FormData()
            form.append("file", file)
            return unwrap((await api.post<ApiResponse<CompanyDto>>(`/companies/${id}/logo`, form, { headers: { "Content-Type": "multipart/form-data" } })).data)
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
    void queryClient.invalidateQueries({ queryKey: companyKeys.all })
    void queryClient.invalidateQueries({ queryKey: ["current-user"] })
}

type CoverAction = { kind: "upload"; file: File; focus: CoverFocus } | { kind: "focus"; focus: CoverFocus } | { kind: "remove" }

const COVER_SUCCESS: Record<CoverAction["kind"], string> = { upload: "Capa atualizada", focus: "Enquadramento salvo", remove: "Capa removida" }

/** Capa do cartão do hub (#189): enviar com o enquadramento, reenquadrar ou remover. */
export function useCompanyCover(id: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (action: CoverAction) => {
            const url = `/companies/${id}/cover`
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

export function useBranches(companyId: string | null) {
    return useQuery({
        queryKey: companyKeys.branches(companyId ?? ""),
        queryFn: async () => unwrap((await api.get<ApiResponse<BranchDto[]>>(`/companies/${companyId}/branches`)).data),
        enabled: !!companyId,
    })
}

export function useSaveBranch(companyId: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ id, input }: { id: string | null; input: Partial<BranchInput> }) =>
            unwrap(
                id
                    ? (await api.patch<ApiResponse<BranchDto>>(`/companies/${companyId}/branches/${id}`, input)).data
                    : (await api.post<ApiResponse<BranchDto>>(`/companies/${companyId}/branches`, input)).data,
            ),
        onSuccess: (_branch, variables) => {
            void queryClient.invalidateQueries({ queryKey: companyKeys.branches(companyId) })
            void queryClient.invalidateQueries({ queryKey: companyKeys.all })
            void queryClient.invalidateQueries({ queryKey: companyKeys.regions(companyId) })
            toast.success(variables.id ? "Filial atualizada" : "Filial criada")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a filial")),
    })
}

export function useRegions(companyId: string | null) {
    return useQuery({
        queryKey: companyKeys.regions(companyId ?? ""),
        queryFn: async () => unwrap((await api.get<ApiResponse<RegionDto[]>>(`/companies/${companyId}/regions`)).data),
        enabled: !!companyId,
    })
}

export function useSaveRegion(companyId: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ id, input }: { id: string | null; input: Partial<RegionInput> }) =>
            unwrap(
                id
                    ? (await api.patch<ApiResponse<RegionDto>>(`/companies/${companyId}/regions/${id}`, input)).data
                    : (await api.post<ApiResponse<RegionDto>>(`/companies/${companyId}/regions`, input)).data,
            ),
        onSuccess: (_region, variables) => {
            void queryClient.invalidateQueries({ queryKey: companyKeys.regions(companyId) })
            // O nome da regional aparece na lista de filiais.
            void queryClient.invalidateQueries({ queryKey: companyKeys.branches(companyId) })
            toast.success(variables.id ? "Regional atualizada" : "Regional criada")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a regional")),
    })
}
