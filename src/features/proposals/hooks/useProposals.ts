"use client"

import axios from "axios"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorCode, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { MessageDto } from "@/features/conversations/types"
import { funnelKeys } from "@/features/funnel/hooks/useFunnel"
import type { ProposalEmitInput, ProposalResultInput, ProposalSendInput } from "../schemas"
import type { ProposalDto, ProposalPreviewContextDto, ProposalRecipientDto, ProposalRevalidationDto, ProposalTemplateDto } from "../types"
import { resultMessage } from "../utils/proposal-actions"
import { documentTitle } from "../utils/proposal-text"

/**
 * Propostas do lead (ficha do cliente). As chaves ficam sob `funnelKeys.all`: o `lead-updated`
 * do tempo real (geração, envio, entregue/lida, resposta) refaz a lista sozinho.
 */

/** Bloqueios pela janela das ofertas (D3): a tela mostra o aviso com as saídas, não um toast. */
export const OFFER_WINDOW_CODES = new Set(["OFFER_ENDED", "VALIDITY_EXCEEDS_OFFER"])

/** Respostas que a tela trata com um diálogo ou aviso (não com toast). */
export const PROPOSAL_CONFIRM_CODES = new Set(["PRICES_CHANGED", "PROPOSAL_OUTDATED", ...OFFER_WINDOW_CODES])

/** `details` de uma resposta de erro da API (ex.: o antes e depois dos preços). */
export function apiErrorDetails<T>(error: unknown): T | null {
    if (!axios.isAxiosError(error)) return null
    return ((error.response?.data as { details?: T } | undefined)?.details ?? null) as T | null
}

export function useLeadProposals(leadId: string | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: funnelKeys.proposals(slug, leadId ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ProposalDto[]>>(`/${slug}/leads/${leadId}/proposals`)).data),
        enabled: Boolean(slug && leadId),
    })
}

export function useLeadProposalTemplates(leadId: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: funnelKeys.proposalTemplates(slug, leadId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ProposalTemplateDto[]>>(`/${slug}/leads/${leadId}/proposals/templates`)).data),
        enabled: Boolean(slug && leadId) && enabled,
    })
}

/** Valores da prévia; com a cotação escolhida, a filial é a da venda dela. */
export function useProposalPreviewContext(leadId: string, quoteId: string | null, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: [...funnelKeys.proposals(slug, leadId), "context", quoteId],
        queryFn: async () =>
            unwrapApi((await api.get<ApiResponse<ProposalPreviewContextDto>>(`/${slug}/leads/${leadId}/proposals/context`, { params: quoteId ? { quoteId } : undefined })).data),
        placeholderData: (previous) => previous,
        enabled: Boolean(slug && leadId) && enabled,
        staleTime: 60_000,
    })
}

export function useProposalRecipients(leadId: string, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: funnelKeys.proposalRecipients(slug, leadId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ProposalRecipientDto[]>>(`/${slug}/leads/${leadId}/proposals/recipients`)).data),
        enabled: Boolean(slug && leadId) && enabled,
    })
}

/** Antes e depois dos preços da nova versão de proposta vencida (TEL-008). */
export function useProposalRevalidation(leadId: string, quoteId: string | null, enabled: boolean) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: [...funnelKeys.proposals(slug, leadId), "revalidation", quoteId],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<ProposalRevalidationDto>>(`/${slug}/leads/${leadId}/proposals/revalidation`, { params: { quoteId } })).data),
        enabled: Boolean(slug && leadId && quoteId) && enabled,
        staleTime: 0,
    })
}

export function useEmitProposal(leadId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: ProposalEmitInput) => unwrapApi((await api.post<ApiResponse<ProposalDto>>(`/${slug}/leads/${leadId}/proposals`, input)).data),
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) }),
        onError: (error) => {
            if (!PROPOSAL_CONFIRM_CODES.has(apiErrorCode(error) ?? "")) toast.error(apiErrorMessage(error, "Não foi possível gerar a proposta agora. Tente de novo em instantes."))
        },
    })
}

export function useSendProposal(leadId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ proposalId, input }: { proposalId: string; input: ProposalSendInput; contatoNome: string }) =>
            unwrapApi((await api.post<ApiResponse<{ proposal: ProposalDto; message: MessageDto }>>(`/${slug}/leads/${leadId}/proposals/${proposalId}/send`, input)).data),
        onSuccess: ({ proposal, message }, { contatoNome }) => {
            const { titulo, artigo } = proposal.categoria
            if (message.status === "falha") toast.error(`Não foi possível enviar ${artigo} ${titulo.toLowerCase()} nº ${proposal.numero} para ${contatoNome}. ${artigo === "o" ? "O documento continua gerado" : "A proposta continua gerada"}.`)
            else toast.success(`${documentTitle(titulo, proposal.numero, proposal.versao)} ${artigo === "o" ? "enviado" : "enviada"} para ${contatoNome}.`)
            void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) })
        },
        onError: (error) => {
            if (!PROPOSAL_CONFIRM_CODES.has(apiErrorCode(error) ?? "")) toast.error(apiErrorMessage(error, "Não foi possível enviar a proposta."))
        },
    })
}

type ResultChange = { proposalId: string } & ({ input: ProposalResultInput } | { undo: true })

/**
 * Registrar, trocar ou desfazer o resultado (RN-022, RN-041) com resposta otimista: o selo muda na
 * hora e volta, com aviso, se o servidor recusar.
 */
export function useProposalResult(leadId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = funnelKeys.proposals(slug, leadId)
    return useMutation({
        mutationFn: async (change: ResultChange) => {
            const url = `/${slug}/leads/${leadId}/proposals/${change.proposalId}/result`
            const response = "undo" in change ? await api.delete<ApiResponse<ProposalDto>>(url) : await api.post<ApiResponse<ProposalDto>>(url, change.input)
            return unwrapApi(response.data)
        },
        onMutate: async (change) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<ProposalDto[]>(key)
            const resposta: ProposalDto["resposta"] =
                "undo" in change
                    ? { situacao: "sem_resposta", origem: null, motivo: null, em: null, por: null }
                    : { situacao: change.input.resultado, origem: "manual", motivo: change.input.motivo ?? null, em: new Date().toISOString(), por: null }
            queryClient.setQueryData<ProposalDto[]>(key, (current) => current?.map((item) => (item.id === change.proposalId ? { ...item, resposta } : item)))
            return { previous }
        },
        onError: (error, _change, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível registrar o resultado."))
        },
        onSuccess: (proposal) => toast.success(resultMessage(proposal)),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) }),
    })
}

/**
 * Abre o PDF numa aba nova ou baixa o arquivo (URL assinada pedida na hora). A aba é aberta no
 * clique — aberta só depois da resposta, o navegador a bloquearia como pop-up. O lead é sempre
 * informado por documento; sem lead, não há chamada (evita `/leads//proposals/...`).
 */
export function useOpenProposalPdf() {
    const slug = useCompanySlug()
    const mutation = useMutation({
        mutationFn: async ({ proposalId, download, lead }: { proposalId: string; download: boolean; tab: Window | null; lead: string }) =>
            unwrapApi((await api.get<ApiResponse<{ url: string }>>(`/${slug}/leads/${lead}/proposals/${proposalId}/pdf`, { params: download ? { download: 1 } : undefined })).data).url,
        onSuccess: (url, { tab }) => {
            if (tab) tab.location.href = url
            else window.location.assign(url)
        },
        onError: (error, { tab }) => {
            tab?.close()
            toast.error(apiErrorMessage(error, "Não foi possível abrir o PDF agora."))
        },
    })
    const run = (proposalId: string, leadId: string, download: boolean) => {
        if (!leadId) {
            toast.error("Não foi possível abrir o PDF agora.")
            return
        }
        mutation.mutate({ proposalId, download, tab: download ? null : window.open("about:blank", "_blank"), lead: leadId })
    }
    return {
        ...mutation,
        open: (proposalId: string, leadId: string) => run(proposalId, leadId, false),
        download: (proposalId: string, leadId: string) => run(proposalId, leadId, true),
    }
}
