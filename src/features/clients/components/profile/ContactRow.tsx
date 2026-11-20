"use client"

import type { ReactNode } from "react"
import { Archive, MessageCircle, Phone } from "lucide-react"
import { Button, IconButton } from "@/components/zaturno/button"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/utils"
import type { ContactDto } from "../../types"
import { CONTACT_PHONE_HINT, contactPhoneKind, formatContactPhone, formatPhone } from "../../utils/phone"

interface ContactRowProps {
    contact: ContactDto
    canEdit: boolean
    /** Atalho do WhatsApp (antes das ações de edição). */
    whatsapp?: ReactNode
    onEdit: () => void
    onPrincipal: () => void
    /** Contato da fonte: arquiva (com confirmação); os demais: remove. */
    onRemove: () => void
}

/** Um contato na ficha: telefones, selo da fonte e ações. */
export function ContactRow({ contact, canEdit, whatsapp, onEdit, onPrincipal, onRemove }: ContactRowProps) {
    return (
        <>
            <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                    {contact.nome}
                    {contact.principal && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">Principal</span>}
                    {contact.fonte && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground" title={`Celular e telefone vêm do ${contact.fonte}`}>
                            {contact.fonte}
                        </span>
                    )}
                </p>
                {contact.celular && (
                    <p className={cn("flex items-center gap-1 text-xs", contact.whatsappValido ? "text-success" : "text-muted-foreground")}>
                        {contact.whatsappValido ? <MessageCircle className="h-3 w-3" aria-hidden /> : <Phone className="h-3 w-3" aria-hidden />}
                        {formatContactPhone(contact.celular, contact.whatsappValido)}
                        {!contact.whatsappValido && ` · ${CONTACT_PHONE_HINT[contactPhoneKind(contact.celular, false) as "fixo" | "invalido"].toLowerCase()}`}
                    </p>
                )}
                {contact.telefone && (
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Phone className="h-3 w-3" aria-hidden /> {formatPhone(contact.telefone)} · fixo
                    </p>
                )}
                {!contact.celular && !contact.telefone && <p className="text-xs text-muted-foreground">Sem telefone</p>}
                {contact.cargo && <p className="text-xs text-muted-foreground">{contact.cargo}</p>}
            </div>
            {whatsapp}
            {canEdit && <IconButton icon="pencil" label={`Editar ${contact.nome}`} onClick={onEdit} />}
            {canEdit && !contact.principal && <IconButton icon="star" label={`Tornar ${contact.nome} o contato principal`} onClick={onPrincipal} />}
            {canEdit &&
                (contact.fonte ? (
                    // "archive" não está no registro de ícones do DS: botão do DS com o ícone do lucide.
                    <Tooltip content={`Arquivar ${contact.nome}`}>
                        <Button appearance="danger-subtle" className="w-9 px-0" aria-label={`Arquivar ${contact.nome}`} onClick={onRemove}>
                            <Archive className="h-4 w-4" aria-hidden />
                        </Button>
                    </Tooltip>
                ) : (
                    <IconButton icon="trash-2" appearance="danger-subtle" label={`Remover ${contact.nome}`} onClick={onRemove} />
                ))}
        </>
    )
}
