"use client"

import { useEffect } from "react"
import { useFieldArray, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { z } from "zod"
import { AnimatePresence, motion } from "framer-motion"
import { Plus, SendHorizontal, Trash2, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FORM_GRID_COMPACT } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useClient } from "@/features/clients/hooks/useClients"
import { formatPhone } from "@/features/clients/utils/phone"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { contactsMessageSchema, type SendMessageInput } from "../../schemas"
import { Field } from "@/components/crm/field"

type ContactsForm = z.input<typeof contactsMessageSchema>

interface ContactShareDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    clientId: string | null
    onSend: (input: SendMessageInput) => void
}

const blank = { nome: "", telefones: [{ phone: "" }], emails: [] as Array<{ email: string }> }

/** Compartilhar cartões de contato: contatos do cliente, o próprio atendente ou outro contato. */
export function ContactShareDialog({ open, onOpenChange, clientId, onSend }: ContactShareDialogProps) {
    const client = useClient(open ? clientId : null)
    const { data: me } = useCurrentUser()
    const form = useForm<ContactsForm, unknown, z.output<typeof contactsMessageSchema>>({ resolver: zodResolver(contactsMessageSchema), defaultValues: { tipo: "contacts", contatos: [] }, mode: "onChange" })
    const { control, register, formState, reset, handleSubmit, watch } = form
    const contacts = useFieldArray({ control, name: "contatos" })
    const current = watch("contatos")

    useEffect(() => {
        if (open) reset({ tipo: "contacts", contatos: [] })
    }, [open, reset])

    const submit = handleSubmit((values) => {
        onSend(values)
        onOpenChange(false)
    })
    const clientContacts = (client.data?.contatos ?? []).filter((contact) => contact.celular)
    const errors = formState.errors.contatos

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <UserRound className="h-5 w-5 text-information" aria-hidden /> Enviar contato
                    </DialogTitle>
                    <DialogDescription>O cliente recebe o cartão e pode salvar o contato ou iniciar uma conversa.</DialogDescription>
                </DialogHeader>
                {clientContacts.length > 0 && (
                    <div className="space-y-1.5">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">Contatos do cliente</p>
                        <div className="flex flex-wrap gap-1.5">
                            {clientContacts.map((contact) => (
                                <Button
                                    key={contact.id}
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={current.some((item) => item.nome === contact.nome && item.telefones[0]?.phone === contact.celular)}
                                    onClick={() => contacts.append({ nome: contact.nome, cargo: contact.cargo || undefined, empresa: client.data?.razaoSocial, telefones: [{ phone: `+${contact.celular}` }], emails: [] })}
                                >
                                    <Plus aria-hidden /> {contact.nome} · {formatPhone(contact.celular!)}
                                </Button>
                            ))}
                        </div>
                    </div>
                )}
                <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="secondary" onClick={() => contacts.append({ ...blank, nome: me?.nome ?? "", emails: me?.email ? [{ email: me.email }] : [] })}>
                        <UserRound aria-hidden /> Meu contato
                    </Button>
                    <Button type="button" size="sm" variant="secondary" onClick={() => contacts.append({ ...blank })}>
                        <Plus aria-hidden /> Outro contato
                    </Button>
                </div>
                <form onSubmit={submit} className="space-y-3" noValidate>
                    <AnimatePresence initial={false}>
                        {contacts.fields.map((field, index) => (
                            <motion.fieldset key={field.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }} className="rounded-lg border border-border p-3">
                                <div className="mb-2 flex items-center justify-between">
                                    <legend className="text-sm font-semibold">Contato {index + 1}</legend>
                                    <button type="button" onClick={() => contacts.remove(index)} className="rounded p-1 text-muted-foreground hover:text-destructive" aria-label={`Remover contato ${index + 1}`}>
                                        <Trash2 className="h-4 w-4" aria-hidden />
                                    </button>
                                </div>
                                <div className={FORM_GRID_COMPACT}>
                                    <Field id={`contact-${index}-nome`} label="Nome" error={errors?.[index]?.nome?.message} className="space-y-1">
                                        <Input aria-invalid={Boolean(errors?.[index]?.nome?.message)} id={`contact-${index}-nome`} {...register(`contatos.${index}.nome`)} />
                                    </Field>
                                    <Field id={`contact-${index}-telefone`} label="Telefone (WhatsApp)" error={errors?.[index]?.telefones?.[0]?.phone?.message} className="space-y-1">
                                        <Input aria-invalid={Boolean(errors?.[index]?.telefones?.[0]?.phone?.message)} id={`contact-${index}-telefone`} inputMode="tel" placeholder="+55 41 99999-9999" {...register(`contatos.${index}.telefones.0.phone`)} />
                                    </Field>
                                    <div className="space-y-1">
                                        <Label htmlFor={`contact-${index}-empresa`}>Empresa</Label>
                                        <Input id={`contact-${index}-empresa`} {...register(`contatos.${index}.empresa`)} />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor={`contact-${index}-cargo`}>Cargo</Label>
                                        <Input id={`contact-${index}-cargo`} {...register(`contatos.${index}.cargo`)} />
                                    </div>
                                </div>
                            </motion.fieldset>
                        ))}
                    </AnimatePresence>
                    {contacts.fields.length === 0 && <p className="rounded-lg bg-muted px-3 py-4 text-center text-sm text-muted-foreground">Escolha um contato do cliente, o seu contato ou adicione outro.</p>}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={contacts.fields.length === 0 || !formState.isValid}>
                            <SendHorizontal aria-hidden /> Enviar
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
