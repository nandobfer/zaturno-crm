"use client"

import { useState } from "react"
import Link from "next/link"
import { MessageCircle, MessageCirclePlus } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Tooltip } from "@/components/zaturno/tooltip"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { NewConversationDialog } from "@/features/conversations/components/new-conversation/NewConversationDialog"
import type { ContactDto } from "../../types"

interface ContactWhatsAppActionProps {
    contact: ContactDto
    clientId: string
    clientName: string
    /** Cliente em opt-out: não recebe mensagem (o servidor também recusa). */
    clientOptOut: boolean
}

/**
 * Atalho do WhatsApp no contato: com conversa (que a pessoa vê), abre no Atendimento; sem, abre a Nova
 * conversa já com o cliente e o contato (a regra do contato — janela, outro responsável, Bolsão — é aplicada lá).
 * Some sem WhatsApp válido ou sem `conversations.view`; bloqueado, com o motivo na dica, em opt-out ou sem
 * `conversations.send_template`.
 */
export function ContactWhatsAppAction({ contact, clientId, clientName, clientOptOut }: ContactWhatsAppActionProps) {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const [starting, setStarting] = useState(false)
    if (!can("conversations.view") || !contact.whatsappValido || !contact.celular) return null

    if (contact.conversaId) {
        return (
            <Tooltip content="Abrir a conversa no Atendimento">
                <Button asChild appearance="subtle" className="w-9 px-0">
                    <Link href={`/${slug}/atendimento?conversa=${contact.conversaId}`} aria-label={`Abrir a conversa com ${contact.nome}`}>
                        <MessageCircle className="h-4 w-4 text-success" aria-hidden />
                    </Link>
                </Button>
            </Tooltip>
        )
    }

    const blocked = clientOptOut ? "Cliente em opt-out: não recebe mensagens" : !can("conversations.send_template") ? "Sem permissão para iniciar conversa por template" : null
    return (
        <>
            {/* O span leva a dica: botão desabilitado não dispara eventos de ponteiro. */}
            <span title={blocked ?? "Iniciar conversa no WhatsApp"}>
                <Button appearance="subtle" className="w-9 px-0" aria-label={`Iniciar conversa com ${contact.nome}`} disabled={blocked !== null} onClick={() => setStarting(true)}>
                    <MessageCirclePlus className="h-4 w-4 text-success" aria-hidden />
                </Button>
            </span>
            {!blocked && (
                <NewConversationDialog
                    open={starting}
                    onOpenChange={setStarting}
                    initialClient={{ id: clientId, nome: clientName, razaoSocial: clientName, documento: "", cidade: "", uf: "", optOut: clientOptOut }}
                    initialContact={{ id: contact.id, nome: contact.nome }}
                />
            )}
        </>
    )
}
