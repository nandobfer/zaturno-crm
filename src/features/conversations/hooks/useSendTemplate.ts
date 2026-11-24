"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import axios from "axios"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { HeaderMediaUploader, UploadedHeaderMedia } from "@/features/whatsapp/template-mapping/components/HeaderMediaField"
import type { MediaHeaderFormat } from "@/features/whatsapp/template-mapping/utils/variables"
import type { MessageDto, QuotedMessageDto, SendableTemplateDto, SendableTemplateListDto } from "../types"
import type { TemplateFieldsInput } from "../schemas"
import { MEDIA_HEADER_TYPE, templateContent, templateShortcuts } from "../utils/template-fill"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { patchMessage, upsertMessage } from "../utils/timeline"
import { failureToast, newTempId, optimisticMessage, postMessage, useTimelineCache } from "./useSendMessage"

/**
 * Templates aprovados do número de envio da empresa e envio pelo atendimento/ficha. Arquivo do
 * cabeçalho: URL pré-assinada → PUT direto ao storage → envio com `midiaCabecalho`.
 */

export const templateKeys = {
    all: (slug: string) => ["conversations", slug, "templates"] as const,
    list: (slug: string, conversationId: string | null, numberId: string | null = null) => ["conversations", slug, "templates", conversationId ?? numberId ?? "unico"] as const,
}

/**
 * Templates aprovados da WABA do número da conversa ou do número informado (ZC-37; sem nenhum, o único número
 * ativo); aprovado, pausado ou excluído na Meta: a lista se atualiza sozinha.
 */
export function useSendableTemplates(enabled: boolean, conversationId: string | null = null, numberId: string | null = null) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({ "whatsapp-templates-updated": () => void queryClient.invalidateQueries({ queryKey: templateKeys.all(slug) }) })
    return useQuery({
        queryKey: templateKeys.list(slug, conversationId, numberId),
        queryFn: async () =>
            unwrapApi(
                (
                    await api.get<ApiResponse<SendableTemplateListDto>>(`/${slug}/conversations/templates`, {
                        params: conversationId ? { conversa: conversationId } : numberId ? { numero: numberId } : {},
                    })
                ).data,
            ),
        enabled: Boolean(slug) && enabled,
        staleTime: 60_000,
        retry: false,
    })
}

/** O que o seletor devolve: template, valores preenchidos e o arquivo do cabeçalho (se houver). */
export interface TemplateDraft {
    template: SendableTemplateDto
    fields: Omit<TemplateFieldsInput, "midiaCabecalho">
    headerFile: File | null
}

interface UploadTarget {
    uploadUrl: string
    storageKey: string
    mimeType: string
    conversationId?: string
}

async function uploadHeader(url: string, file: File, mediaType: string, onProgress?: (value: number | null) => void): Promise<UploadTarget & { fileName: string; fileSize: number }> {
    const target = unwrapApi((await api.post<ApiResponse<UploadTarget>>(url, { fileName: file.name, mimeType: file.type, fileSize: file.size, mediaType })).data)
    try {
        await axios.put(target.uploadUrl, file, {
            headers: { "Content-Type": target.mimeType },
            onUploadProgress: (event) => onProgress?.(event.total ? Math.round((event.loaded / event.total) * 100) : null),
        })
    } catch {
        throw new Error("Não foi possível enviar o arquivo ao storage. Verifique a conexão e tente novamente.")
    }
    return { ...target, fileName: file.name, fileSize: file.size }
}

const headerMediaType = (template: SendableTemplateDto) => (template.header && template.header.format !== "TEXT" ? MEDIA_HEADER_TYPE[template.header.format] : null)

/** Envio na conversa aberta, com balão otimista já renderizado (texto final com as variáveis). */
export function useSendTemplate(conversationId: string) {
    const cache = useTimelineCache(conversationId)
    return useMutation({
        mutationFn: async ({ draft, responderA }: { draft: TemplateDraft; responderA?: string; citada?: QuotedMessageDto | null; tempId: string }) => {
            const mediaType = headerMediaType(draft.template)
            let midiaCabecalho: TemplateFieldsInput["midiaCabecalho"]
            if (mediaType && draft.headerFile) {
                const target = await uploadHeader(`/${cache.slug}/conversations/${conversationId}/messages/upload-url`, draft.headerFile, mediaType)
                midiaCabecalho = { storageKey: target.storageKey, mimeType: target.mimeType, fileName: target.fileName, fileSize: target.fileSize }
            }
            return postMessage(cache.slug, conversationId, { tipo: "template", ...draft.fields, ...(midiaCabecalho ? { midiaCabecalho } : {}), ...(responderA ? { responderA } : {}) })
        },
        onMutate: async ({ draft, citada, tempId }) => {
            await cache.cancel()
            const previewUrl = draft.headerFile && typeof URL.createObjectURL === "function" ? URL.createObjectURL(draft.headerFile) : undefined
            const conteudo = templateContent(draft.template, draft.fields)
            const mediaType = headerMediaType(draft.template)
            if (mediaType && draft.headerFile) conteudo.midia = { mediaType, mimeType: draft.headerFile.type, fileName: draft.headerFile.name, fileSize: draft.headerFile.size, status: "disponivel" }
            const message: MessageDto = { ...optimisticMessage(tempId, { tipo: "template", ...draft.fields }, { citada: citada ?? null }), conteudo, local: previewUrl ? { previewUrl } : undefined }
            cache.update((current) => upsertMessage(current, message))
            return { tempId, previewUrl }
        },
        onSuccess: (message, _variables, context) => {
            cache.update((current) => upsertMessage(current, context?.previewUrl ? { ...message, local: { previewUrl: context.previewUrl } } : message, context?.tempId))
            failureToast(message)
            cache.settle()
        },
        onError: (error, _variables, context) => {
            const reason = error instanceof Error && !axios.isAxiosError(error) ? error.message : apiErrorMessage(error, "O template não foi enviado. Tente novamente.")
            if (context) cache.update((current) => patchMessage(current, context.tempId, { status: "falha", erro: { code: "ENVIO", message: reason, retryable: false } }))
            toast.error(reason)
        },
    })
}

/**
 * Iniciar conversa (Nova conversa): sempre por `contacts/{id}/conversation`, que assume a conversa
 * para quem inicia. O corpo já vem com os valores resolvidos e o arquivo do cabeçalho já enviado; a conversa é a do
 * número escolhido (`whatsappNumberId`, ZC-37).
 */
export function useStartConversation(contactId: string, numberId: string | null) {
    const slug = useCompanySlug()
    return useMutation({
        mutationFn: async (body: TemplateFieldsInput): Promise<{ conversationId: string }> => {
            const result = unwrapApi(
                (await api.post<ApiResponse<{ conversationId: string; message: MessageDto }>>(`/${slug}/contacts/${contactId}/conversation`, { ...body, whatsappNumberId: numberId })).data,
            )
            failureToast(result.message)
            return { conversationId: result.conversationId }
        },
    })
}

/**
 * Arquivo do cabeçalho da Nova conversa, no formato do mapa de templates (`HeaderMediaUploader`):
 * URL assinada pelo contato (garante a conversa: escopo, opt-out, outro responsável) → PUT.
 */
export function useUploadConversationHeaderMedia(contactId: string, numberId: string | null): HeaderMediaUploader {
    const slug = useCompanySlug()
    const [progress, setProgress] = useState<number | null>(null)
    const mutation = useMutation({
        mutationFn: async ({ file, format }: { file: File; format: MediaHeaderFormat }): Promise<UploadedHeaderMedia> => {
            setProgress(0)
            const query = numberId ? `?numero=${encodeURIComponent(numberId)}` : ""
            const target = await uploadHeader(`/${slug}/contacts/${contactId}/conversation/upload-url${query}`, file, MEDIA_HEADER_TYPE[format], setProgress)
            return { storageKey: target.storageKey, fileName: target.fileName, mimeType: target.mimeType, fileSize: target.fileSize, previewUrl: URL.createObjectURL(file) }
        },
        onError: (error) => toast.error(startConversationErrorMessage(error)),
        onSettled: () => setProgress(null),
    })
    return { mutate: mutation.mutate, isPending: mutation.isPending, progress }
}

/** Mensagem pt-BR de uma falha ao iniciar (upload ao storage ou resposta da API). */
export function startConversationErrorMessage(error: unknown): string {
    return error instanceof Error && !axios.isAxiosError(error) ? error.message : apiErrorMessage(error, "Não foi possível iniciar a conversa.")
}

export { newTempId }

/** Atalhos para as variáveis: contato, cliente, atendente e empresa atual. */
export function useTemplateShortcuts(contactName: string | null, clientName: string | null) {
    const slug = useCompanySlug()
    const { data: me } = useCurrentUser()
    const company = me?.empresas.find((item) => item.slug === slug)
    return templateShortcuts({ contactName, clientName, userName: me?.nome, companyName: company?.nome })
}
