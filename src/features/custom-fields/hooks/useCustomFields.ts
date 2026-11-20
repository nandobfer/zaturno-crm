"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { CUSTOM_FIELDS_EVENT, type CustomFieldEntity } from "../constants"
import type { CustomFieldInput, CustomFieldUpdate } from "../schemas"
import type { PanelSetting } from "@/features/data-sources/panels/config"
import { DATA_SOURCES_EVENT } from "@/features/data-sources/constants"
import type { CustomFieldDto, CustomFieldSettingsDto } from "../types"

export const customFieldKeys = {
    /** Prefixo de todas as entidades (`settings(slug)`) ou de uma (`settings(slug, "produtos")`). */
    settings: (slug: string, entidade?: CustomFieldEntity) => (entidade ? (["settings", slug, "custom-fields", entidade] as const) : (["settings", slug, "custom-fields"] as const)),
    /** Sob `["clients", slug]`: a ficha e o formulário refazem junto com os clientes. */
    active: (slug: string, entidade: CustomFieldEntity) => ["clients", slug, "custom-fields", entidade] as const,
}

/** Rotas de Configurações por entidade: produto em Configurações › Produtos (`settings.products.*`). */
const settingsPath = (slug: string, entidade: CustomFieldEntity) => (entidade === "produtos" ? `/${slug}/settings/products/custom-fields` : `/${slug}/settings/custom-fields`)

/** Aba "Ficha do cliente" (ou Configurações › Produtos): todos os campos (com os arquivados). */
export function useCustomFieldSettings(entidade: CustomFieldEntity = "clientes") {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: customFieldKeys.settings(slug, entidade),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CustomFieldSettingsDto>>(settingsPath(slug, entidade))).data),
        enabled: Boolean(slug),
        retry: false,
    })
}

/** Campos ativos da entidade, para a ficha e o formulário (quem vê clientes; produto: quem vê produtos). */
export function useActiveCustomFields(entidade: CustomFieldEntity = "clientes", enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: customFieldKeys.active(slug, entidade),
        queryFn: async () =>
            unwrapApi(
                (entidade === "produtos"
                    ? await api.get<ApiResponse<CustomFieldDto[]>>(`/${slug}/products/custom-fields`)
                    : await api.get<ApiResponse<CustomFieldDto[]>>(`/${slug}/clients/custom-fields`, { params: { entidade } })
                ).data,
            ),
        enabled: enabled && Boolean(slug),
        staleTime: 60_000,
    })
}

function useRefreshCustomFields() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return () => {
        void queryClient.invalidateQueries({ queryKey: customFieldKeys.settings(slug) })
        void queryClient.invalidateQueries({ queryKey: ["clients", slug, "custom-fields"] })
        void queryClient.invalidateQueries({ queryKey: ["clients", slug, "source-status"] })
        // Os atributos do produto alimentam o Agente Vendedor (família, roteiro e fichas).
        void queryClient.invalidateQueries({ queryKey: ["sales-agent", slug] })
    }
}

/**
 * Tempo real: outra pessoa criou, editou, arquivou ou reordenou um campo, ou trocou a fonte dos clientes
 * (`data-sources-updated`: painéis e "Dados do {fonte}" vêm dela) → refaz a aba, a ficha e o formulário.
 */
export function useCustomFieldsRealtime() {
    const refresh = useRefreshCustomFields()
    useCompanyRealtime({ [CUSTOM_FIELDS_EVENT]: refresh, [DATA_SOURCES_EVENT]: refresh })
}

export function useCreateCustomField(entidade: CustomFieldEntity = "clientes") {
    const slug = useCompanySlug()
    const refresh = useRefreshCustomFields()
    return useMutation({
        mutationFn: async (input: CustomFieldInput) => unwrapApi((await api.post<ApiResponse<CustomFieldDto>>(settingsPath(slug, entidade), input)).data),
        onSuccess: (field) => {
            refresh()
            toast.success(`Campo "${field.rotulo}" criado.`)
        },
    })
}

export function useUpdateCustomField(entidade: CustomFieldEntity = "clientes") {
    const slug = useCompanySlug()
    const refresh = useRefreshCustomFields()
    return useMutation({
        mutationFn: async ({ id, input }: { id: string; input: CustomFieldUpdate }) =>
            unwrapApi((await api.patch<ApiResponse<CustomFieldDto>>(`${settingsPath(slug, entidade)}/${id}`, input)).data),
        onSuccess: () => refresh(),
    })
}

/** Arquivar/restaurar com toast (o formulário de edição usa `useUpdateCustomField` e mostra os erros no campo). */
export function useArchiveCustomField(entidade: CustomFieldEntity = "clientes") {
    const update = useUpdateCustomField(entidade)
    return useMutation({
        mutationFn: ({ field, arquivado }: { field: CustomFieldDto; arquivado: boolean }) => update.mutateAsync({ id: field.id, input: { arquivado } }),
        onSuccess: (field, { arquivado }) => toast.success(arquivado ? `Campo "${field.rotulo}" arquivado: os valores continuam gravados.` : `Campo "${field.rotulo}" restaurado.`),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível alterar o campo.")),
    })
}

/** Reordenar com resposta otimista: a lista muda na hora e volta, com toast, se o servidor recusar. */
export function useReorderCustomFields(entidade: CustomFieldEntity = "clientes") {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = useRefreshCustomFields()
    const key = customFieldKeys.settings(slug, entidade)
    return useMutation({
        mutationFn: async (ids: string[]) => unwrapApi((await api.put<ApiResponse<CustomFieldDto[]>>(`${settingsPath(slug, entidade)}/reorder`, { entidade, ids })).data),
        onMutate: async (ids) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<CustomFieldSettingsDto>(key)
            if (previous) {
                const byId = new Map(previous.campos.map((field) => [field.id, field]))
                const reordered = ids.map((id) => byId.get(id)).filter((field): field is CustomFieldDto => Boolean(field))
                queryClient.setQueryData<CustomFieldSettingsDto>(key, { ...previous, campos: [...reordered, ...previous.campos.filter((field) => field.arquivado)] })
            }
            return { previous }
        },
        onError: (error, _ids, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível reordenar os campos."))
        },
        onSettled: () => refresh(),
    })
}

/** Painéis da ficha (ligar/desligar e ordem) com resposta otimista: muda na hora e volta, com toast, se o servidor recusar. */
export function useUpdateClientPanels() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = useRefreshCustomFields()
    const key = customFieldKeys.settings(slug, "clientes")
    return useMutation({
        mutationFn: async (paineis: PanelSetting[]) => unwrapApi((await api.put<ApiResponse<PanelSetting[]>>(`/${slug}/settings/client-panels`, { paineis })).data),
        onMutate: async (paineis) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<CustomFieldSettingsDto>(key)
            if (previous?.fonteClientes) queryClient.setQueryData<CustomFieldSettingsDto>(key, { ...previous, fonteClientes: { ...previous.fonteClientes, paineis } })
            return { previous }
        },
        onError: (error, _paineis, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível alterar os painéis."))
        },
        onSettled: () => refresh(),
    })
}
