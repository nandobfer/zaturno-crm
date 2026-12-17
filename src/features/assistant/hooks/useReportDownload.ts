"use client"

import { createContext, useContext } from "react"
import { useMutation } from "@tanstack/react-query"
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
    // Mutação (e não consulta): cada clique pede uma URL nova e nenhuma URL anterior fica guardada para ser reaberta
    // quando a rota recusa (ex.: 403 depois de perder a permissão, ZC-89).
    const mutation = useMutation({
        mutationFn: async () => {
            if (!slug) throw new Error("Sem empresa")
            const { data } = await api.get<{ data: { url: string } }>(`/${slug}/reports/${file.id}/download`, { params: { download: 1 } })
            return data.data.url
        },
    })
    return {
        /** Busca uma URL assinada nova e só abre o download quando ela chega (mesma aba; o S3 devolve attachment). */
        download: async (): Promise<{ data: string | null; error: unknown; forbidden: boolean }> => {
            try {
                const url = await mutation.mutateAsync()
                window.location.assign(url)
                return { data: url, error: null, forbidden: false }
            } catch (error) {
                return { data: null, error, forbidden: (error as { response?: { status?: number } } | null)?.response?.status === 403 }
            }
        },
        downloading: mutation.isPending,
    }
}
