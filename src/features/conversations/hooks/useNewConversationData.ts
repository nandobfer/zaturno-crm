"use client"

import { useMemo } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { clientKeys, unwrapApi } from "@/features/clients/hooks/useClients"
import type { NewConversationContactInput } from "@/features/clients/schemas"
import type { CampaignTemplateListDto } from "@/features/campaigns/types"
import { whatsAppTemplateKeys } from "@/features/settings/hooks/useWhatsAppTemplates"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import type { StartContactListDto } from "../types"
import { conversationMappingIssues, toStartConversationInput, type ConversationRecipient } from "../utils/conversation-template-mapping"
import type { NewConversationState } from "./useNewConversationFlow"

/** Dados da Nova conversa: contatos para iniciar, templates do mapa e o destinatário. */

export const newConversationKeys = {
    contacts: (slug: string, clientId: string) => ["clients", slug, "nova-conversa-contatos", clientId] as const,
    contactsByNumber: (slug: string, clientId: string, numberId: string | null) => ["clients", slug, "nova-conversa-contatos", clientId, numberId ?? "unico"] as const,
}

/** Contatos do cliente com o estado de cada um NO NÚMERO escolhido (conversa existente, assumida, opt-out). */
export function useStartContacts(clientId: string | null, numberId: string | null) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: newConversationKeys.contactsByNumber(slug, clientId ?? "", numberId),
        queryFn: async () =>
            unwrapApi((await api.get<ApiResponse<StartContactListDto>>(`/${slug}/clients/${clientId}/conversation-contacts`, { params: numberId ? { numero: numberId } : {} })).data),
        enabled: Boolean(slug) && Boolean(clientId) && Boolean(numberId),
        staleTime: 0,
    })
}

/** "+ Novo número": cria (ou vincula o não identificado) e devolve o id para já selecionar. */
export function useAddConversationContact(clientId: string) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: NewConversationContactInput) =>
            unwrapApi((await api.post<ApiResponse<{ contactId: string; vinculado: boolean }>>(`/${slug}/clients/${clientId}/conversation-contacts`, input)).data),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: newConversationKeys.contacts(slug, clientId) })
            void queryClient.invalidateQueries({ queryKey: clientKeys.detail(slug, clientId) })
        },
    })
}

/** Templates aprovados do número escolhido, no formato do mapa (o mesmo da campanha); o tempo real dos templates atualiza. */
export function useMappableTemplates(numberId: string | null, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: [...whatsAppTemplateKeys.all(slug), "conversation", numberId ?? "unico"],
        queryFn: async () => unwrapApi((await api.get<ApiResponse<CampaignTemplateListDto>>(`/${slug}/conversations/whatsapp-templates`, { params: numberId ? { numero: numberId } : {} })).data),
        enabled: Boolean(slug) && enabled,
        retry: false,
        staleTime: 30_000,
    })
}

/**
 * Etapa Template: lista, template escolhido, destinat\u00e1rio (cliente, contato, respons\u00e1vel, quem envia
 * e a empresa), pend\u00eancias do mapa e o corpo pronto para enviar (`null` enquanto houver pend\u00eancia).
 */
export function useNewConversationTemplate(state: Pick<NewConversationState, "client" | "contact" | "draft" | "numberId">) {
    const slug = useCompanySlug()
    const { data: me } = useCurrentUser()
    const list = useMappableTemplates(state.numberId, Boolean(state.contact) && Boolean(state.numberId))
    const contacts = useStartContacts(state.client?.id ?? null, state.numberId)
    const cliente = contacts.data?.cliente
    const template = state.draft ? list.data?.templates.find((item) => item.templateId === state.draft!.templateId) : undefined
    const recipient = useMemo<ConversationRecipient | null>(
        () =>
            cliente && state.contact
                ? {
                      cliente: { razaoSocial: cliente.razaoSocial, nomeFantasia: cliente.nomeFantasia, cidade: cliente.cidade, uf: cliente.uf },
                      contato: { nome: state.contact.nome },
                      responsavel: { vendedor: cliente.vendedor, filial: cliente.filial },
                      atendente: { nome: me?.nome ?? "" },
                      empresa: { nome: me?.empresas.find((item) => item.slug === slug)?.nome ?? "" },
                  }
                : null,
        [cliente, state.contact, me, slug],
    )
    const issues = template && state.draft && recipient ? conversationMappingIssues(template, state.draft, recipient) : []
    const body = template && state.draft && recipient && issues.length === 0 ? toStartConversationInput(template, state.draft, recipient) : null
    return { list, template, recipient, issues, body, missing: Boolean(state.draft && list.data && !template), businessName: list.data?.numero ?? "WhatsApp" }
}
