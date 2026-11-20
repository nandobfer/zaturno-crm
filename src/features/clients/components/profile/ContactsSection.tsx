"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { listItem } from "@/components/motion/presets"
import type { ContactDto } from "../../types"
import { useContactMutation } from "../../hooks/useClientMutations"
import { ContactForm } from "./ContactForm"
import { ContactRow } from "./ContactRow"
import { ContactWhatsAppAction } from "./ContactWhatsAppAction"

interface ContactsSectionProps {
    clientId: string
    /** Para o atalho do WhatsApp (atalhos do template e bloqueio por opt-out). */
    clientName: string
    clientOptOut: boolean
    contacts: ContactDto[]
    canEdit: boolean
}

/**
 * Contatos do cliente: um principal; celular (WhatsApp, só ele recebe campanha) e/ou fixo (FR-016).
 * Contato da fonte dona: telefones travados e "remover" arquiva (a sincronização não o traz de volta).
 */
export function ContactsSection({ clientId, clientName, clientOptOut, contacts, canEdit }: ContactsSectionProps) {
    const [adding, setAdding] = useState(false)
    const [editingId, setEditingId] = useState<string | null>(null)
    const [archiving, setArchiving] = useState<ContactDto | null>(null)
    const mutation = useContactMutation(clientId)

    const remove = (contact: ContactDto) => (contact.fonte ? setArchiving(contact) : mutation.mutate({ type: "remove", contactId: contact.id }))

    return (
        <section aria-labelledby="contatos-title" className="space-y-3">
            <div className="flex items-center justify-between">
                <h3 id="contatos-title" className="text-sm font-semibold">
                    Contatos
                </h3>
                {canEdit && !adding && (
                    <Button size="sm" appearance="subtle" iconBefore="plus" onClick={() => setAdding(true)}>
                        Adicionar
                    </Button>
                )}
            </div>
            <AnimatePresence initial={false}>{adding && <ContactForm key="novo-contato" clientId={clientId} onDone={() => setAdding(false)} />}</AnimatePresence>
            {contacts.length === 0 ? (
                <p className="rounded-lg border border-dashed p-3 text-center text-xs text-muted-foreground">Nenhum contato cadastrado.</p>
            ) : (
                <ul className="space-y-2">
                    <AnimatePresence initial={false}>
                        {contacts.map((contact) => (
                            <motion.li key={contact.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit">
                                <AnimatePresence mode="wait" initial={false}>
                                    {editingId === contact.id ? (
                                        <ContactForm key="editar" clientId={clientId} contact={contact} onDone={() => setEditingId(null)} />
                                    ) : (
                                        <motion.div key="ver" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="flex items-center gap-3 rounded-lg border p-2.5">
                                            <ContactRow
                                                contact={contact}
                                                canEdit={canEdit}
                                                whatsapp={<ContactWhatsAppAction contact={contact} clientId={clientId} clientName={clientName} clientOptOut={clientOptOut} />}
                                                onEdit={() => setEditingId(contact.id)}
                                                onPrincipal={() => mutation.mutate({ type: "update", contactId: contact.id, input: { principal: true } })}
                                                onRemove={() => remove(contact)}
                                            />
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            <ConfirmDialog
                open={archiving !== null}
                onOpenChange={(open) => !open && setArchiving(null)}
                title={`Arquivar o contato “${archiving?.nome ?? ""}”?`}
                description={`Ele vem do ${archiving?.fonte ?? ""}: some da ficha e das campanhas, e a sincronização não o traz de volta. Para restaurar, adicione de novo um contato com o mesmo celular.`}
                confirmLabel="Arquivar"
                onConfirm={() => {
                    if (archiving) mutation.mutate({ type: "remove", contactId: archiving.id, arquivar: true })
                    setArchiving(null)
                }}
            />
        </section>
    )
}
