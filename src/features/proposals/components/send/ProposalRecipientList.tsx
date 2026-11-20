"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { UserX } from "lucide-react"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusBadge } from "@/components/crm/status-badge"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import type { ProposalRecipientDto } from "../../types"

interface ProposalRecipientListProps {
    recipients: { data?: ProposalRecipientDto[]; isLoading: boolean; isError: boolean; refetch: () => unknown }
    value: string | null
    onChange: (contactId: string) => void
}

/**
 * Destinatários (RN-030): contatos do cliente com o principal primeiro, celular e a janela de
 * 24 h. Sem WhatsApp válido ou em opt-out aparecem desabilitados com o motivo.
 */
export function ProposalRecipientList({ recipients, value, onChange }: ProposalRecipientListProps) {
    if (recipients.isLoading) {
        return (
            <div className="space-y-2" aria-busy="true">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
            </div>
        )
    }
    if (recipients.isError) return <ErrorState title="Não foi possível carregar os contatos." onRetry={() => void recipients.refetch()} />
    const list = recipients.data ?? []
    if (list.length === 0) {
        return <EmptyState icon={UserX} className="py-6" title="O cliente não tem contatos." description="Cadastre um contato com WhatsApp na ficha para enviar a proposta." />
    }
    return (
        <RadioGroup value={value ?? ""} onValueChange={onChange} aria-label="Contato que recebe a proposta" className="space-y-1.5">
            {list.map((recipient) => {
                const windowOpen = Boolean(recipient.janelaExpiraEm)
                return (
                    <Label
                        key={recipient.contactId}
                        htmlFor={`destinatario-${recipient.contactId}`}
                        className="flex cursor-pointer items-center gap-3 rounded-lg border p-2.5 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
                    >
                        <RadioGroupItem value={recipient.contactId} id={`destinatario-${recipient.contactId}`} disabled={Boolean(recipient.bloqueio)} />
                        <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 text-sm font-medium">
                                {recipient.nome}
                                {recipient.principal && <StatusBadge tone="brand">Principal</StatusBadge>}
                            </span>
                            <span className="block text-xs text-muted-foreground">{recipient.celular || "Sem celular"}</span>
                        </span>
                        {recipient.bloqueio ? (
                            <StatusBadge tone="danger">{recipient.bloqueio}</StatusBadge>
                        ) : windowOpen ? (
                            <StatusBadge tone="success">Janela aberta até {format(new Date(recipient.janelaExpiraEm!), "HH:mm", { locale: ptBR })}</StatusBadge>
                        ) : (
                            <StatusBadge tone="warning">Janela fechada</StatusBadge>
                        )}
                    </Label>
                )
            })}
        </RadioGroup>
    )
}
