"use client"

import { useEffect, useRef, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ChevronRight, MessageCircle, Plus, UserRound, UserX } from "lucide-react"
import { fadeUp, listItem } from "@/components/motion/presets"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { formatContactPhone } from "@/features/clients/utils/phone"
import { useStartContacts } from "../../hooks/useNewConversationData"
import type { FlowClient } from "../../hooks/useNewConversationFlow"
import type { StartContactDto } from "../../types"
import { NewContactForm } from "./NewContactForm"
import { guideTarget } from "@/features/guides/catalog/targets"
import { WhatsAppNumberPicker } from "@/features/whatsapp/numbers/components/WhatsAppNumberPicker"
import { useWhatsAppNumberOptions } from "@/features/whatsapp/numbers/hooks/useWhatsAppNumberOptions"

interface ContactStepProps {
    client: FlowClient
    selectedId: string | null
    /** Contato a aplicar assim que a lista chegar (atalho da ficha ou número recém-cadastrado). */
    autoPickId: string | null
    onAutoPicked: () => void
    onPick: (contact: StartContactDto) => void
    canCreate: boolean
    /** Número de WhatsApp da nova conversa (ZC-37): o estado de cada contato é o desse número. */
    numberId: string | null
    onNumberChange: (numberId: string) => void
}

/**
 * Etapa 2: o número de WhatsApp pelo qual a conversa sai ("Enviar pelo número", ZC-37) e os contatos com WhatsApp,
 * com o estado de cada um nesse número; os bloqueados aparecem desabilitados com o motivo.
 */
export function ContactStep({ client, selectedId, autoPickId, onAutoPicked, onPick, canCreate, numberId, onNumberChange }: ContactStepProps) {
    const reduceMotion = useReducedMotion()
    const numbers = useWhatsAppNumberOptions()
    const contacts = useStartContacts(client.id, numberId)
    const [creating, setCreating] = useState(false)
    const onPickRef = useRef(onPick)
    useEffect(() => {
        onPickRef.current = onPick
    }, [onPick])

    // Contato pedido de fora (atalho da ficha): aplica a regra dele (abrir, template ou mostrar o motivo).
    useEffect(() => {
        if (!autoPickId || !contacts.data || contacts.isFetching) return
        const found = contacts.data.contatos.find((item) => item.id === autoPickId)
        onAutoPicked()
        if (found?.habilitado) onPickRef.current(found)
    }, [autoPickId, contacts.data, contacts.isFetching, onAutoPicked])

    // Número recém-cadastrado (ou vinculado): recarrega e já aplica a regra dele.
    const pickCreated = async (contactId: string) => {
        const found = (await contacts.refetch()).data?.contatos.find((item) => item.id === contactId)
        if (found?.habilitado) onPick(found)
    }

    const picker = (
        <div {...guideTarget("atendimento.nova-conversa.numero")}>
            <WhatsAppNumberPicker numbers={numbers.data} isLoading={numbers.isLoading} value={numberId} onChange={onNumberChange} autoSelectFirst />
        </div>
    )
    if (!numbers.isLoading && !numbers.data?.length) return picker
    if (numbers.isLoading || !numberId || contacts.isLoading) {
        return (
            <div className="space-y-3">
                {picker}
                <div className="space-y-2" aria-busy="true">
                    {[0, 1, 2].map((index) => (
                        <Skeleton key={index} className="h-14 w-full" />
                    ))}
                </div>
            </div>
        )
    }
    if (contacts.isError) {
        return (
            <div className="space-y-3">
                {picker}
                <ErrorState title="Não foi possível carregar os contatos" onRetry={() => void contacts.refetch()} />
            </div>
        )
    }

    const list = contacts.data?.contatos ?? []
    const hasEligible = list.some((item) => item.habilitado)
    return (
        <div className="space-y-3">
            {picker}
            <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-sm text-muted-foreground">
                    Contatos de <span className="font-medium text-foreground">{client.nome}</span>
                </p>
                {canCreate && !creating && (
                    <Button type="button" variant="outline" size="sm" onClick={() => setCreating(true)}>
                        <Plus aria-hidden /> Novo número
                    </Button>
                )}
            </div>
            <AnimatePresence initial={false}>
                {creating && (
                    <motion.div key="novo" variants={fadeUp} initial="hidden" animate="visible" exit="exit">
                        <NewContactForm
                            clientId={client.id}
                            onCancel={() => setCreating(false)}
                            onCreated={(contactId) => {
                                setCreating(false)
                                void pickCreated(contactId)
                            }}
                        />
                    </motion.div>
                )}
            </AnimatePresence>
            {list.length === 0 ? (
                <EmptyState icon={UserX} title="Nenhum contato com WhatsApp válido" description={canCreate ? "Cadastre um número para iniciar a conversa." : undefined} />
            ) : (
                <ul className="max-h-[45vh] space-y-1.5 overflow-y-auto md:max-h-[40vh]" aria-label="Contatos">
                    <AnimatePresence initial={false} mode="popLayout">
                        {list.map((contact) => (
                            <motion.li key={contact.id} layout={reduceMotion ? false : "position"} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                <ContactItem contact={contact} active={contact.id === selectedId} onPick={onPick} />
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            {list.length > 0 && !hasEligible && <p className="text-xs text-muted-foreground">Nenhum contato com WhatsApp válido{canCreate ? ": cadastre um novo número." : "."}</p>}
        </div>
    )
}

function ContactItem({ contact, active, onPick }: { contact: StartContactDto; active: boolean; onPick: (contact: StartContactDto) => void }) {
    const phone = contact.celular ? formatContactPhone(contact.celular, contact.whatsappValido) : contact.telefone ? formatContactPhone(contact.telefone, false) : "Sem telefone"
    return (
        <button
            type="button"
            disabled={!contact.habilitado}
            aria-pressed={active}
            onClick={() => onPick(contact)}
            className={cn(
                "flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors",
                !contact.habilitado ? "cursor-not-allowed border-border opacity-60" : active ? "border-primary bg-primary/5" : "border-border hover:bg-muted",
            )}
        >
            <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{contact.nome}</span>
                <span className="block truncate text-xs text-muted-foreground">
                    {contact.cargo ? `${contact.cargo} · ` : ""}
                    {phone}
                </span>
                {contact.motivo && <span className={cn("mt-0.5 block text-xs", contact.habilitado ? "text-primary" : "text-destructive")}>{contact.motivo}</span>}
            </span>
            {contact.acao === "abrir_conversa" || contact.acao === "iniciar" ? (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden /> {contact.acao === "iniciar" ? "Iniciar conversa" : "Abrir conversa"}
                </span>
            ) : contact.habilitado ? (
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : null}
        </button>
    )
}
