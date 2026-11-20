"use client"

import { useEffect, useState } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorCode, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { QuoteCatalogQuery, QuoteCreateInput, QuoteUpdateInput } from "../schemas"
import type { MessageDto } from "@/features/conversations/types"
import type { QuoteSendInput } from "@/features/proposals/schemas"
import type { QuoteCatalogDto, QuoteCreditDto, QuoteDto, QuoteRepriceDto } from "../types"
import { quoteLabel } from "../utils/quote-code"
import { funnelKeys } from "./useFunnel"

/** Valor que só muda depois de `delay` ms sem novas mudanças (busca e total em digitação). */
export function useDebouncedValue<T>(value: T, delay = 350): T {
    const [debounced, setDebounced] = useState(value)
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay)
        return () => clearTimeout(timer)
    }, [value, delay])
    return debounced
}

/** Catálogo da cotação: todo o catálogo ativo (busca no servidor; o resultado anterior fica na tela enquanto digita). */
export function useQuoteCatalog(leadId: string, query: QuoteCatalogQuery, enabled: boolean) {
    const slug = useCompanySlug()
    const busca = query.busca?.trim() ?? ""
    const filialVendaId = query.filialVendaId ?? ""
    return useQuery({
        queryKey: funnelKeys.quoteCatalog(slug, leadId, busca, query.oferta, filialVendaId),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<QuoteCatalogDto>>(`/${slug}/leads/${leadId}/quotes/catalog`, { params: { busca: busca || undefined, oferta: query.oferta, filialVendaId: filialVendaId || undefined } })).data),
        enabled: Boolean(slug && leadId) && enabled,
        placeholderData: keepPreviousData,
        staleTime: 30_000,
    })
}

/** Cotações do lead (o `lead-updated` do tempo real refaz a lista). */
export function useQuotes(leadId: string | null | undefined) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: funnelKeys.quotes(slug, leadId ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<QuoteDto[]>>(`/${slug}/leads/${leadId}/quotes`)).data),
        enabled: Boolean(slug && leadId),
    })
}

/**
 * Alerta de limite de crédito (RN-013): por cotação aberta e, com `total`, do total em edição.
 * Informativo: falha ou demora nunca travam a cotação.
 */
export function useQuoteCredit(leadId: string | null | undefined, total?: number, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: [...funnelKeys.quotes(slug, leadId ?? ""), "credit", total ?? null],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<QuoteCreditDto>>(`/${slug}/leads/${leadId}/quotes/credit`, { params: { total } })).data),
        enabled: Boolean(slug && leadId) && enabled,
        placeholderData: keepPreviousData,
        staleTime: 60_000,
        retry: false,
    })
}

export function useSaveQuote(leadId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ quoteId, input }: { quoteId?: string; input: QuoteCreateInput | QuoteUpdateInput }) => {
            const base = `/${slug}/leads/${leadId}/quotes`
            if (quoteId) return unwrapApi((await api.patch<ApiResponse<QuoteDto>>(`${base}/${quoteId}`, input)).data)
            return unwrapApi((await api.post<ApiResponse<QuoteDto>>(base, input)).data)
        },
        onSuccess: (_quote, { quoteId }) => {
            toast.success(quoteId ? "Cotação atualizada." : "Cotação criada.")
            void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar a cotação.")),
    })
}

/**
 * Cancelar cotação (RN-012), com resposta otimista: a cotação some das abertas na hora e volta,
 * com aviso, se o servidor recusar.
 */
export function useCancelQuote(leadId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const key = funnelKeys.quotes(slug, leadId)
    return useMutation({
        mutationFn: async (quoteId: string) => unwrapApi((await api.post<ApiResponse<{ propostas: number }>>(`/${slug}/leads/${leadId}/quotes/${quoteId}/cancel`)).data),
        onMutate: async (quoteId) => {
            await queryClient.cancelQueries({ queryKey: key })
            const previous = queryClient.getQueryData<QuoteDto[]>(key)
            queryClient.setQueryData<QuoteDto[]>(key, (current) => current?.map((quote) => (quote.id === quoteId ? { ...quote, status: "cancelada", canceladaEm: new Date().toISOString() } : quote)))
            return { previous }
        },
        onError: (error, _quoteId, context) => {
            if (context?.previous) queryClient.setQueryData(key, context.previous)
            toast.error(apiErrorMessage(error, "Não foi possível cancelar a cotação."))
        },
        onSuccess: ({ propostas }) => toast.success(propostas > 0 ? `Cotação cancelada, com ${propostas === 1 ? "1 proposta" : `${propostas} propostas`}.` : "Cotação cancelada."),
        onSettled: () => void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) }),
    })
}

/** Bloqueios pela janela das ofertas (D3): a tela mostra o aviso com as saídas. */
export const QUOTE_OFFER_CODES = new Set(["OFFER_ENDED", "VALIDITY_EXCEEDS_OFFER"])

/** Antes e depois dos itens com oferta encerrada ("Atualizar preços", D3). */
export function useQuoteRepricePreview(leadId: string, quoteId: string | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: [...funnelKeys.quotes(slug, leadId), "reprice", quoteId],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<QuoteRepriceDto>>(`/${slug}/leads/${leadId}/quotes/${quoteId}/reprice`)).data),
        enabled: Boolean(slug && leadId && quoteId),
        staleTime: 0,
    })
}

export function useRepriceQuote(leadId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (quoteId: string) => unwrapApi((await api.post<ApiResponse<QuoteDto>>(`/${slug}/leads/${leadId}/quotes/${quoteId}/reprice`)).data),
        onSuccess: () => {
            toast.success("Preços atualizados. Confira a cotação antes de gerar ou enviar.")
            void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) })
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível atualizar os preços.")),
    })
}

/** Envio direto da cotação (RN-045 a RN-051); bloqueio das ofertas volta para a tela, sem toast. */
export function useSendQuote(leadId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async ({ quoteId, sendId, input }: { quoteId: string; contatoNome: string } & ({ sendId?: undefined; input: QuoteSendInput } | { sendId: string; input: Pick<QuoteSendInput, "legenda" | "template"> })) => {
            const base = `/${slug}/leads/${leadId}/quotes/${quoteId}`
            const url = sendId ? `${base}/sends/${sendId}/resend` : `${base}/send`
            return unwrapApi((await api.post<ApiResponse<{ quote: QuoteDto; message: MessageDto }>>(url, input)).data)
        },
        onSuccess: ({ quote, message }, { contatoNome }) => {
            const codigo = quoteLabel(quote)
            if (message.status === "falha") toast.error(`Não foi possível enviar a cotação ${codigo} para ${contatoNome}. Tente reenviar.`)
            else toast.success(`Cotação ${codigo} enviada para ${contatoNome}.`)
            void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) })
        },
        onError: (error) => {
            if (!QUOTE_OFFER_CODES.has(apiErrorCode(error) ?? "")) toast.error(apiErrorMessage(error, "Não foi possível enviar a cotação."))
        },
    })
}

/** PDF de um envio (como foi enviado). A aba abre no clique para o navegador não bloquear. */
export function useOpenQuoteSendPdf(leadId: string) {
    const slug = useCompanySlug()
    const mutation = useMutation({
        mutationFn: async ({ quoteId, sendId }: { quoteId: string; sendId: string; tab: Window | null }) =>
            unwrapApi((await api.get<ApiResponse<{ url: string }>>(`/${slug}/leads/${leadId}/quotes/${quoteId}/sends/${sendId}/pdf`)).data).url,
        onSuccess: (url, { tab }) => {
            if (tab) tab.location.href = url
            else window.location.assign(url)
        },
        onError: (error, { tab }) => {
            tab?.close()
            toast.error(apiErrorMessage(error, "Não foi possível abrir o PDF agora."))
        },
    })
    return { ...mutation, open: (quoteId: string, sendId: string) => mutation.mutate({ quoteId, sendId, tab: window.open("about:blank", "_blank") }) }
}

/** "Baixar PDF" do documento atual, sem registrar envio (o servidor devolve o arquivo). */
export function quotePdfUrl(slug: string, leadId: string, quoteId: string) {
    return `/api/${slug}/leads/${leadId}/quotes/${quoteId}/pdf`
}
