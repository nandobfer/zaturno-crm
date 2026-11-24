"use client"

import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { apiErrorCode, apiErrorDetails, apiErrorMessage } from "@/lib/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { clientKeys } from "@/features/clients/hooks/useClients"
import type { TemplateFieldsInput } from "../schemas"
import { newConversationKeys } from "./useNewConversationData"
import { startConversationErrorMessage, useStartConversation } from "./useSendTemplate"

interface SubmitOptions {
    clientId: string
    contactId: string
    /** Número de WhatsApp da nova conversa (ZC-37). */
    numberId: string | null
    /** Conversa iniciada (ou a de outro atendente, pelo "Abrir conversa" do aviso). */
    onSent: (conversationId: string) => void
}

/**
 * Envio da Nova conversa: sucesso → toast, caches de conversas e clientes e abre a conversa. Falha →
 * toast com a mensagem da API (com "Abrir conversa" quando outro atendente já responde) e o modal
 * continua com tudo preenchido; opt-out/outro responsável/Bolsão recarregam os contatos.
 */
export function useSubmitNewConversation({ clientId, contactId, numberId, onSent }: SubmitOptions) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const start = useStartConversation(contactId, numberId)
    const mutate = (body: TemplateFieldsInput) =>
        start.mutate(body, {
            onSuccess: ({ conversationId }) => {
                toast.success("Conversa iniciada.")
                void queryClient.invalidateQueries({ queryKey: ["conversations", slug] })
                void queryClient.invalidateQueries({ queryKey: clientKeys.all(slug) })
                onSent(conversationId)
            },
            onError: (error) => {
                const code = apiErrorCode(error)
                const conversationId = apiErrorDetails<{ conversationId?: string }>(error)?.conversationId
                if (code === "BLOCKED_ASSUMIDA_OUTRO" && conversationId) {
                    toast.error(apiErrorMessage(error), { action: { label: "Abrir conversa", onClick: () => onSent(conversationId) } })
                } else {
                    toast.error(startConversationErrorMessage(error))
                }
                if (code?.startsWith("BLOCKED_") || code === "BOLSAO_FORBIDDEN") void queryClient.invalidateQueries({ queryKey: newConversationKeys.contacts(slug, clientId) })
            },
        })
    return { mutate, isPending: start.isPending }
}
