"use client"

import { useState } from "react"
import axios from "axios"
import { useMutation, useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { whatsAppTemplateKeys } from "@/features/settings/hooks/useWhatsAppTemplates"
import type { UploadedHeaderMedia } from "@/features/whatsapp/template-mapping/components/HeaderMediaField"
import type { MediaHeaderFormat } from "../utils/template-variables"
import type { CampaignTemplateListDto } from "../types"

/** Sob o prefixo dos templates do WhatsApp. */
export const campaignTemplateKey = (slug: string, numberId: string | null = null) => [...whatsAppTemplateKeys.all(slug), "campaign", numberId ?? "unico"] as const

/** Templates aprovados do número de envio da campanha (etapa WhatsApp, ZC-37); sem número, nada é consultado. */
export function useCampaignTemplates(numberId: string | null, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: campaignTemplateKey(slug, numberId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CampaignTemplateListDto>>(`/${slug}/campaigns/whatsapp-templates`, { params: { numero: numberId } })).data),
        enabled: Boolean(slug) && Boolean(numberId) && enabled,
        retry: false,
        staleTime: 30_000,
    })
}

export type { UploadedHeaderMedia } from "@/features/whatsapp/template-mapping/components/HeaderMediaField"

/** Arquivo do cabeçalho: URL assinada → PUT direto do navegador ao storage. */
export function useUploadCampaignHeaderMedia() {
    const slug = useCompanySlug()
    const [progress, setProgress] = useState<number | null>(null)
    const mutation = useMutation({
        mutationFn: async ({ file, format }: { file: File; format: MediaHeaderFormat }): Promise<UploadedHeaderMedia> => {
            setProgress(0)
            const target = unwrapApi(
                (
                    await api.post<ApiResponse<{ uploadUrl: string; storageKey: string; mimeType: string }>>(`/${slug}/campaigns/header-media/upload-url`, {
                        format,
                        fileName: file.name,
                        mimeType: file.type,
                        fileSize: file.size,
                    })
                ).data,
            )
            try {
                await axios.put(target.uploadUrl, file, {
                    headers: { "Content-Type": target.mimeType },
                    onUploadProgress: (event) => setProgress(event.total ? Math.round((event.loaded / event.total) * 100) : null),
                })
            } catch {
                throw new Error("Não foi possível enviar o arquivo ao storage. Verifique a conexão e tente novamente.")
            }
            return { storageKey: target.storageKey, fileName: file.name, mimeType: target.mimeType, fileSize: file.size, previewUrl: URL.createObjectURL(file) }
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível enviar o arquivo.")),
        onSettled: () => setProgress(null),
    })
    return { ...mutation, progress }
}

/** URL do arquivo já salvo (redireciona para a URL assinada). */
export const headerMediaHref = (slug: string, storageKey: string) => `/api/${slug}/campaigns/header-media?key=${encodeURIComponent(storageKey)}`
