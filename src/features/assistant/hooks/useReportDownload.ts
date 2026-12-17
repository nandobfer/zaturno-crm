"use client"

import { createContext, useContext } from "react"
import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { AssistantFileRef } from "../types"

/**
 * Download do arquivo entregue na conversa (relatório em PDF, ZC-30; planilha XLSX ou CSV, ZC-89). O cartão NÃO guarda
 * link: ao clicar, pede a URL assinada à rota autenticada da empresa (`GET /{slug}/reports/{id}/download?download=1`),
 * comum aos formatos, que confere dono, empresa e a
 * permissão da área do relatório. Assim o cartão continua funcionando ao reabrir a conversa e o storage nunca fica
 * exposto de forma permanente.
 *
 * A empresa do arquivo vem do próprio cartão (gravada no passo), com fallback para a aberta na tela.
 */

export interface ReportDownloadContextValue {
    /** Empresa aberta (slug), para arquivos antigos sem empresa gravada. */
    companySlug: string | null
}

export const ReportDownloadContext = createContext<ReportDownloadContextValue>({ companySlug: null })

export function useReportDownload(file: AssistantFileRef) {
    const { companySlug } = useContext(ReportDownloadContext)
    const slug = file.empresa ?? companySlug
    const query = useQuery({
        queryKey: ["assistant-report-url", file.id, slug],
        queryFn: async () => {
            if (!slug) throw new Error("Sem empresa")
            const { data } = await api.get<{ data: { url: string } }>(`/${slug}/reports/${file.id}/download`, { params: { download: 1 } })
            return data.data.url
        },
        enabled: false,
        staleTime: 0,
        gcTime: 0,
    })
    return {
        /** Busca a URL assinada e abre o download (mesma aba; o S3 devolve attachment). */
        download: async () => {
            const result = await query.refetch()
            if (result.data) window.location.assign(result.data)
            return result
        },
        downloading: query.isFetching,
    }
}
