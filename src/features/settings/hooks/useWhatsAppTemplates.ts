"use client"

import { useState } from "react"
import axios from "axios"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { WHATSAPP_TEMPLATES_EVENT } from "@/features/whatsapp/constants"
import type { MediaFormat, TemplateFormData } from "../schemas/whatsapp-template.schema"
import type { TemplateMediaDto, TemplateMediaUploadUrlDto, WhatsAppTemplateDto, WhatsAppTemplateListDto } from "../types"

/** Chaves do cache dos templates do WhatsApp (as listas das etapas ficam sob o mesmo prefixo). */
export const whatsAppTemplateKeys = {
    all: (slug: string) => ["settings", slug, "whatsapp", "templates"] as const,
    list: (slug: string, numberId: string | null) => ["settings", slug, "whatsapp", "templates", "list", numberId ?? "unico"] as const,
}

const base = (slug: string) => `/${slug}/settings/whatsapp/templates`
/** Número cujos templates são usados (ZC-37); `null` = o único ativo da empresa. */
const numberParams = (numberId: string | null) => (numberId ? { numero: numberId } : {})

/** Templates da WABA de um número da empresa (Configurações › WhatsApp › Templates). */
export function useWhatsAppTemplates(numberId: string | null, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: whatsAppTemplateKeys.list(slug, numberId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<WhatsAppTemplateListDto>>(base(slug), { params: numberParams(numberId) })).data),
        enabled: Boolean(slug) && enabled,
        retry: false,
        staleTime: 30_000,
    })
}

/** "Sincronizar com a Meta": força a sincronização e troca a lista. */
export function useSyncWhatsAppTemplates(numberId: string | null) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async () => unwrapApi((await api.get<ApiResponse<WhatsAppTemplateListDto>>(base(slug), { params: { refresh: "true", ...numberParams(numberId) } })).data),
        onSuccess: (data) => {
            queryClient.setQueryData(whatsAppTemplateKeys.list(slug, numberId), data)
            toast.success(data.syncError ? "A Meta não respondeu; a lista mostra a última sincronização." : "Templates sincronizados com a Meta.")
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível sincronizar os templates.")),
    })
}

/** Um template da lista (não há rota de leitura de um só): mesma consulta e mesmo cache da lista. */
export function useWhatsAppTemplate(templateId: string | null, numberId: string | null) {
    const list = useWhatsAppTemplates(numberId)
    const template = templateId ? list.data?.templates.find((item) => item.templateId === templateId) : undefined
    return { ...list, template }
}

export function useSaveWhatsAppTemplate(templateId: string | null, numberId: string | null) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (data: TemplateFormData) => {
            const config = { params: numberParams(numberId) }
            const response = templateId
                ? await api.put<ApiResponse<WhatsAppTemplateDto>>(`${base(slug)}/${encodeURIComponent(templateId)}`, data, config)
                : await api.post<ApiResponse<WhatsAppTemplateDto>>(base(slug), data, config)
            return unwrapApi(response.data)
        },
        onSuccess: (saved) => {
            const key = whatsAppTemplateKeys.list(slug, numberId)
            const previous = queryClient.getQueryData<WhatsAppTemplateListDto>(key)
            if (previous) {
                const exists = previous.templates.some((item) => item.templateId === saved.templateId)
                const templates = exists ? previous.templates.map((item) => (item.templateId === saved.templateId ? saved : item)) : [saved, ...previous.templates]
                queryClient.setQueryData<WhatsAppTemplateListDto>(key, { ...previous, templates })
            }
            void queryClient.invalidateQueries({ queryKey: whatsAppTemplateKeys.all(slug) })
        },
    })
}

/** Exclusão com resposta otimista (o item some da lista) e reversão com toast em caso de falha. */
export function useDeleteWhatsAppTemplate(numberId: string | null) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = whatsAppTemplateKeys.list(slug, numberId)
    return useMutation({
        mutationFn: async (template: WhatsAppTemplateDto) =>
            unwrapApi((await api.delete<ApiResponse<{ templateId: string }>>(`${base(slug)}/${encodeURIComponent(template.templateId)}`, { params: numberParams(numberId) })).data),
        onMutate: async (template) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<WhatsAppTemplateListDto>(key)
            if (previous) queryClient.setQueryData<WhatsAppTemplateListDto>(key, { ...previous, templates: previous.templates.filter((item) => item.templateId !== template.templateId) })
            return { previous }
        },
        onError: (error, _template, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível excluir o template."))
        },
        onSuccess: (_result, template) => toast.success(`Template "${template.name}" excluído.`),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: whatsAppTemplateKeys.all(slug) }),
    })
}

/** Tempo real: a lista é refeita quando um template da empresa muda (criado, editado, sincronizado, aprovado...). */
export function useWhatsAppTemplatesRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({ [WHATSAPP_TEMPLATES_EVENT]: () => void queryClient.invalidateQueries({ queryKey: whatsAppTemplateKeys.all(slug) }) })
}

/**
 * Envio do exemplo do cabeçalho de mídia: URL assinada → PUT direto ao storage (sem o limite de
 * corpo da Vercel) → registro na Meta, que devolve o `mediaHandle`.
 */
export function useUploadTemplateMedia(numberId: string | null) {
    const slug = useCompanySlug()
    const [progress, setProgress] = useState<number | null>(null)
    const mutation = useMutation({
        mutationFn: async ({ file, format }: { file: File; format: MediaFormat }): Promise<TemplateMediaDto & { fileName: string; mimeType: string }> => {
            setProgress(0)
            const url = `${base(slug)}/media`
            const target = unwrapApi(
                (await api.post<ApiResponse<TemplateMediaUploadUrlDto>>(`${url}/upload-url`, { format, fileName: file.name, mimeType: file.type, size: file.size }, { params: numberParams(numberId) })).data,
            )
            try {
                await axios.put(target.uploadUrl, file, {
                    headers: { "Content-Type": file.type },
                    onUploadProgress: (event) => setProgress(event.total ? Math.round((event.loaded / event.total) * 100) : null),
                })
            } catch {
                throw new Error("Não foi possível enviar o arquivo ao storage. Verifique a conexão e tente novamente.")
            }
            setProgress(100)
            const media = unwrapApi((await api.post<ApiResponse<TemplateMediaDto>>(url, { format, key: target.key, fileName: file.name }, { params: numberParams(numberId) })).data)
            return { ...media, fileName: file.name, mimeType: file.type }
        },
        onSettled: () => setProgress(null),
    })
    return { ...mutation, progress }
}
