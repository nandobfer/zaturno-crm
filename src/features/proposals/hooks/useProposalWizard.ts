"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { z } from "zod"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { quoteMaxDays } from "@/features/funnel/components/quotes/OfferWindowAlert"
import type { QuoteDto } from "@/features/funnel/types"
import { proposalEmitSchema, type ProposalEmitInput } from "../schemas"
import type { ProposalDto, ProposalRevalidationDto } from "../types"
import { brDate, proposalVariables, validUntil } from "../utils/proposal-text"
import { defaultCaption, EMPTY_SEND_DRAFT, toSendInput, type ProposalSendDraft } from "../utils/send-draft"
import { apiErrorDetails, OFFER_WINDOW_CODES, useEmitProposal, useLeadProposalTemplates, useProposalPreviewContext, useProposalRevalidation, useSendProposal } from "./useProposals"
import { useProposalSendOptions } from "./useProposalSendOptions"

type FormValues = z.input<typeof proposalEmitSchema>

interface WizardInput {
    leadId: string
    open: boolean
    quotes: readonly QuoteDto[]
    proposals: readonly ProposalDto[]
    initialQuoteId: string | null
    /** Destinatário preferido do envio (contato da conversa aberta no Atendimento). */
    preferredContactId?: string | null
}

export const openQuotesWithItems = (quotes: readonly QuoteDto[]) => quotes.filter((quote) => quote.status === "aberta" && quote.itens.length > 0)

/**
 * Estado do assistente "Nova proposta" (TEL-004), uma sessão por abertura: cotação e modelo
 * (etapa 1), texto, validade e pagamento com prévia (etapa 2, mesmo schema da API; validade e
 * pagamento obrigatórios, validade nunca além do fim das ofertas — D3) e envio (etapa 3). Trocar
 * o modelo recarrega o texto. Nova versão de proposta vencida pede a confirmação dos preços
 * revalidados (TEL-008).
 */
export function useProposalWizard({ leadId, open, quotes, proposals, initialQuoteId, preferredContactId }: WizardInput) {
    const templates = useLeadProposalTemplates(leadId, open)
    const emit = useEmitProposal(leadId)
    const sendMutation = useSendProposal(leadId)
    const openQuotes = useMemo(() => openQuotesWithItems(quotes), [quotes])
    const form = useForm<FormValues, unknown, ProposalEmitInput>({
        resolver: zodResolver(proposalEmitSchema),
        defaultValues: { quoteId: initialQuoteId ?? openQuotes[0]?.id ?? "", templateId: "", texto: "", validadeDias: undefined, pagamento: "" },
        mode: "onChange",
    })
    const values = form.watch()
    const context = useProposalPreviewContext(leadId, values.quoteId || null, open)
    const quote = openQuotes.find((item) => item.id === values.quoteId)
    const template = templates.data?.find((item) => item.id === values.templateId)
    const previous = proposals.filter((item) => item.quoteId === values.quoteId).sort((a, b) => b.versao - a.versao)[0]
    const numero = previous?.numero ?? null
    const versao = previous ? previous.versao + 1 : 1
    const validadeDias = Number(values.validadeDias) || 0
    const maxDias = quote ? quoteMaxDays(quote) : null
    const validadeAcima = maxDias !== null && validadeDias > maxDias
    const ofertaEncerrada = Boolean(quote && quote.ofertasEncerradas > 0)
    const [offerMessage, setOfferMessage] = useState<string | null>(null)
    const revalidation = useProposalRevalidation(leadId, values.quoteId || null, open && Boolean(previous?.vencida))
    const [priceCheck, setPriceCheck] = useState<ProposalRevalidationDto | null>(null)

    const [draft, setDraft] = useState<ProposalSendDraft>(EMPTY_SEND_DRAFT)
    const onDraft = useCallback((next: ProposalSendDraft) => setDraft(next), [])
    const captionFor = useCallback((name: string) => defaultCaption(name, numero, brDate(validUntil(new Date(), validadeDias))), [numero, validadeDias])
    const send = useProposalSendOptions(leadId, open, draft, onDraft, captionFor, preferredContactId)

    const applyTemplate = useCallback(
        (templateId: string) => {
            const chosen = templates.data?.find((item) => item.id === templateId)
            if (!chosen) return
            form.setValue("templateId", chosen.id, { shouldValidate: true })
            form.setValue("texto", chosen.texto, { shouldValidate: true })
        },
        [form, templates.data],
    )

    // Primeiro modelo (o da filial do cliente vem antes) quando a lista chega.
    useEffect(() => {
        if (open && !form.getValues("templateId") && templates.data?.[0]) applyTemplate(templates.data[0].id)
    }, [open, templates.data, applyTemplate, form])

    const variaveis = context.data
        ? proposalVariables({
              contatoNome: send.recipient?.nome ?? context.data.contatoPrincipalNome,
              clienteNome: context.data.clienteNome,
              clienteNomeFantasia: context.data.clienteNomeFantasia,
              clienteDocumento: context.data.clienteDocumento,
              clienteCidade: context.data.clienteCidade,
              clienteUf: context.data.clienteUf,
              responsavelNome: context.data.responsavelNome,
              empresaNome: context.data.empresaNome,
              filialNome: context.data.filialNome,
              vendedor: { nome: context.data.vendedorNome, telefone: context.data.vendedorTelefone, email: context.data.vendedorEmail },
              numero: numero ?? "a definir",
              total: quote?.total ?? 0,
              economia: quote?.economia ?? 0,
              pagamento: values.pagamento ?? "",
              validaAte: validUntil(new Date(), validadeDias),
              emitidaEm: new Date(),
          })
        : {}

    const errors = form.formState.errors
    const pending: string[][] = [
        [!quote && "Cotação", !template && "Modelo", ofertaEncerrada && "Oferta encerrada"].filter((item): item is string => Boolean(item)),
        [
            errors.texto && "Texto",
            (errors.validadeDias || validadeAcima || !values.validadeDias) && "Validade",
            (errors.pagamento || !values.pagamento?.trim()) && "Pagamento",
        ].filter((item): item is string => Boolean(item)),
        send.problem ? ["Envio"] : [],
    ]

    /** Gera a proposta (e envia, se pedido). Preços mudaram desde a vencida: abre a revalidação. */
    const generate = async (input: ProposalEmitInput, withSend: boolean): Promise<ProposalDto | null> => {
        const created = await emit.mutateAsync({ ...input, ...(send.recipient ? { contactId: send.recipient.contactId } : {}) }).catch((error: unknown) => {
            const code = apiErrorCode(error) ?? ""
            if (code === "PRICES_CHANGED") setPriceCheck(apiErrorDetails<ProposalRevalidationDto>(error))
            if (OFFER_WINDOW_CODES.has(code)) setOfferMessage(apiErrorMessage(error, ""))
            return null
        })
        if (!created) return null
        if (withSend && send.recipient && !send.problem) {
            // Mensagem padrão sai com o número e a validade gravados, iguais ao PDF e à ficha.
            const legenda = send.isDefaultCaption(draft.legenda) ? defaultCaption(send.recipient.nome, created.numero, brDate(created.validaAte)) : draft.legenda
            await sendMutation.mutateAsync({ proposalId: created.id, input: toSendInput({ ...draft, legenda }, send.recipient, send.template), contatoNome: send.recipient.nome }).catch(() => null)
        }
        return created
    }

    return {
        form,
        values,
        templates,
        context,
        openQuotes,
        quote,
        template,
        previous,
        numero,
        versao,
        validadeAcima,
        maxDias,
        ofertaEncerrada,
        offerMessage,
        clearOfferMessage: () => setOfferMessage(null),
        revalidation,
        priceCheck,
        clearPriceCheck: () => setPriceCheck(null),
        variaveis,
        draft,
        onDraft,
        send,
        pending,
        applyTemplate,
        generate,
        busy: emit.isPending || sendMutation.isPending,
    }
}

export type ProposalWizardState = ReturnType<typeof useProposalWizard>
