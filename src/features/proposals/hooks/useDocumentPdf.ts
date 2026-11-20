"use client"

import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { quotePdfUrl } from "@/features/funnel/hooks/useQuotes"
import type { ClientDocumentDto } from "../types"
import { useOpenProposalPdf } from "./useProposals"

/**
 * Endereço do PDF para o modal do histórico do cliente:
 * - proposta: URL assinada do PDF gerado;
 * - cotação enviada: o PDF como o cliente recebeu (último envio);
 * - cotação nunca enviada: o PDF atual, gerado na hora (`?inline=1`, `quotes.view`), baixado como
 *   arquivo para o modal tratar o erro (endereço `blob:`; quem exibe libera com `URL.revokeObjectURL`).
 */
export function useDocumentPdfUrl(doc: ClientDocumentDto | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: ["clients", slug, "document-pdf", doc?.tipo, doc?.id, doc?.tipo === "cotacao" ? (doc.ultimoEnvio?.id ?? "atual") : null],
        queryFn: async () => {
            if (!doc) return ""
            const base = `/${slug}/leads/${doc.leadId}`
            if (doc.tipo === "proposta") return unwrapApi((await api.get<ApiResponse<{ url: string }>>(`${base}/proposals/${doc.id}/pdf`)).data).url
            if (doc.ultimoEnvio) return unwrapApi((await api.get<ApiResponse<{ url: string }>>(`${base}/quotes/${doc.id}/sends/${doc.ultimoEnvio.id}/pdf`)).data).url
            const pdf = await api.get<Blob>(`${base}/quotes/${doc.id}/pdf`, { params: { inline: 1 }, responseType: "blob" })
            return URL.createObjectURL(pdf.data)
        },
        enabled: Boolean(slug && doc?.leadId),
        // URLs assinadas vencem: cada abertura do modal busca de novo.
        gcTime: 0,
        staleTime: 0,
        retry: false,
    })
}

/** "Baixar PDF" direto, como na ficha do funil: proposta pela URL assinada; cotação, o PDF atual. */
export function useDownloadDocumentPdf() {
    const slug = useCompanySlug()
    const proposalPdf = useOpenProposalPdf()
    return (doc: ClientDocumentDto) => {
        if (!doc.leadId) {
            toast.error("Não foi possível baixar o PDF agora.")
            return
        }
        if (doc.tipo === "proposta") proposalPdf.download(doc.id, doc.leadId)
        else window.location.assign(quotePdfUrl(slug, doc.leadId, doc.id))
    }
}
