"use client"

import { useEffect, useRef } from "react"
import { useSendableTemplates } from "@/features/conversations/hooks/useSendTemplate"
import { documentTemplates, sendDraftProblem, type ProposalSendDraft } from "../utils/send-draft"
import { useProposalRecipients } from "./useProposals"

/**
 * Contatos (com a janela de 24 h e o número de envio de cada um) e templates com cabeçalho de documento do número do
 * contato escolhido. Escolher o
 * contato preenche a mensagem padrão (`captionFor`); sem contato no rascunho, escolhe o primeiro
 * que pode receber: o `preferredContactId` (contato da conversa aberta no Atendimento) quando ele
 * pode receber; senão, o primeiro (o principal vem antes). Enquanto não for editada, a mensagem
 * padrão acompanha o `captionFor` (ex.: a validade digitada no assistente).
 */
export function useProposalSendOptions(
    leadId: string,
    enabled: boolean,
    draft: ProposalSendDraft,
    onDraft: (draft: ProposalSendDraft) => void,
    captionFor: (contactName: string) => string,
    preferredContactId?: string | null,
) {
    const recipients = useProposalRecipients(leadId, enabled)
    const list = recipients.data ?? []
    const recipient = list.find((item) => item.contactId === draft.contactId)
    // Templates da WABA do número pelo qual o documento sai para o contato escolhido (ZC-37).
    const numberId = recipient?.whatsappNumberId ?? null
    const templates = useSendableTemplates(enabled && Boolean(numberId), null, numberId)
    const documentList = documentTemplates(templates.data?.templates ?? [])
    const template = documentList.find((item) => item.templateId === draft.templateId)
    const lastCaption = useRef<string | null>(null)

    const captionOf = (contactName: string) => (lastCaption.current = captionFor(contactName))

    const selectContact = (contactId: string) => {
        const chosen = list.find((item) => item.contactId === contactId)
        onDraft({ ...draft, contactId, legenda: chosen ? captionOf(chosen.nome) : draft.legenda })
    }

    useEffect(() => {
        if (draft.contactId || !recipients.data) return
        const preferred = preferredContactId ? recipients.data.find((item) => item.contactId === preferredContactId && !item.bloqueio) : undefined
        const first = preferred ?? recipients.data.find((item) => !item.bloqueio)
        if (first) onDraft({ ...draft, contactId: first.contactId, legenda: (lastCaption.current = captionFor(first.nome)) })
    }, [draft, recipients.data, onDraft, captionFor, preferredContactId])

    const recipientName = recipient?.nome
    useEffect(() => {
        if (recipientName === undefined || draft.legenda !== lastCaption.current) return
        const next = captionFor(recipientName)
        if (next === draft.legenda) return
        lastCaption.current = next
        onDraft({ ...draft, legenda: next })
    }, [draft, recipientName, onDraft, captionFor])

    return {
        recipients,
        templates,
        list,
        documentList,
        recipient,
        template,
        selectContact,
        /** A legenda ainda é a mensagem padrão (não editada)? Use em handlers, não no render. */
        isDefaultCaption: (legenda: string) => legenda === lastCaption.current,
        problem: recipients.isLoading ? "Carregando os contatos..." : sendDraftProblem(draft, recipient, template),
    }
}
