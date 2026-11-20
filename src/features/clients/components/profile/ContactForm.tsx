"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { motion } from "framer-motion"
import { Lock } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { PhoneInput } from "@/components/crm/phone-input"
import { FORM_GRID } from "@/components/crm/form-grid"
import { contactInputSchema, contactNameSchema, type ContactData, type ContactInput, type ContactNameInput, type ContactUpdate } from "../../schemas"
import type { ContactDto } from "../../types"
import { formatContactPhone, formatPhone } from "../../utils/phone"
import { useContactMutation } from "../../hooks/useClientMutations"
import { Field } from "@/components/crm/field"
import { useErrorFocus } from "@/hooks/useErrorFocus"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"

const EMPTY: ContactInput = { nome: "", cargo: "", celular: "", telefone: "", principal: false }
const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } } as const

interface ContactFormProps {
    clientId: string
    /** Sem contato = adicionar. */
    contact?: ContactDto
    onDone: () => void
}

/** Adicionar ou editar contato. Contato da fonte: só nome e cargo; os telefones ficam travados. */
export function ContactForm({ clientId, contact, onDone }: ContactFormProps) {
    if (contact?.fonte) return <SourceContactForm clientId={clientId} contact={contact} fonte={contact.fonte} onDone={onDone} />
    return <FullContactForm clientId={clientId} contact={contact} onDone={onDone} />
}

function Actions({ pending, onCancel }: { pending: boolean; onCancel: () => void }) {
    return (
        <div className="flex justify-end gap-2">
            <Button size="sm" onClick={onCancel}>
                Cancelar
            </Button>
            <Button type="submit" size="sm" appearance="primary" isLoading={pending}>
                Salvar contato
            </Button>
        </div>
    )
}

function FullContactForm({ clientId, contact, onDone }: ContactFormProps) {
    const mutation = useContactMutation(clientId)
    const defaults: ContactInput = contact
        ? {
              nome: contact.nome,
              cargo: contact.cargo,
              celular: contact.celular ? formatContactPhone(contact.celular, contact.whatsappValido) : "",
              telefone: contact.telefone ? formatPhone(contact.telefone) : "",
              principal: contact.principal,
          }
        : EMPTY
    const form = useForm<ContactInput, unknown, ContactData>({ resolver: zodResolver(contactInputSchema), defaultValues: defaults, mode: "onChange" })
    const errors = form.formState.errors
    const { ref: formRef, focusError } = useErrorFocus()

    const submit = form.handleSubmit(async (input) => {
        // Na edição, só o que mudou: telefone intocado não é regravado. `getFieldState` lê o estado atual
        // (o `formState.dirtyFields` da renderização perde a troca colada de uma vez, sem nova renderização).
        const changed = (name: "celular" | "telefone") => form.getFieldState(name).isDirty
        const changes: ContactUpdate = { nome: input.nome, cargo: input.cargo, ...(changed("celular") ? { celular: input.celular } : {}), ...(changed("telefone") ? { telefone: input.telefone } : {}) }
        const action = contact ? { type: "update" as const, contactId: contact.id, input: changes } : { type: "add" as const, input }
        const saved = await mutation.mutateAsync(action).catch((error: unknown) => {
            // Celular de outro contato (#157): a mensagem fica no campo, com o foco nele, e o formulário segue aberto.
            if (applyServerFieldErrors(form.setError, error, ["celular"])) focusError()
            return null
        })
        if (saved) onDone()
    })

    return (
        <motion.form {...reveal} ref={formRef} onSubmit={submit} className="space-y-3 overflow-hidden rounded-xl border bg-muted/30 p-3">
            <div className={FORM_GRID}>
                <TextField id={`${contact?.id ?? "novo"}-nome`} label="Nome" error={errors.nome?.message} {...form.register("nome")} />
                <TextField id={`${contact?.id ?? "novo"}-cargo`} label="Cargo" error={errors.cargo?.message} {...form.register("cargo")} />
                <Field id={`${contact?.id ?? "novo"}-celular`} label="Celular (WhatsApp)" error={errors.celular?.message}>
                    <PhoneInput id={`${contact?.id ?? "novo"}-celular`} placeholder="(41) 99999-0000" {...form.register("celular")} />
                </Field>
                <Field id={`${contact?.id ?? "novo"}-telefone`} label="Telefone fixo" error={errors.telefone?.message}>
                    <PhoneInput id={`${contact?.id ?? "novo"}-telefone`} placeholder="(41) 3333-0000" {...form.register("telefone")} />
                </Field>
            </div>
            <Actions pending={mutation.isPending} onCancel={onDone} />
        </motion.form>
    )
}

function SourceContactForm({ clientId, contact, fonte, onDone }: Required<ContactFormProps> & { fonte: string }) {
    const mutation = useContactMutation(clientId)
    const form = useForm<ContactNameInput>({ resolver: zodResolver(contactNameSchema), defaultValues: { nome: contact.nome, cargo: contact.cargo }, mode: "onChange" })
    const errors = form.formState.errors

    const submit = form.handleSubmit(async (input) => {
        if (await mutation.mutateAsync({ type: "update", contactId: contact.id, input }).catch(() => null)) onDone()
    })

    return (
        <motion.form {...reveal} onSubmit={submit} className="space-y-3 overflow-hidden rounded-xl border bg-muted/30 p-3">
            <div className={FORM_GRID}>
                <TextField id={`${contact.id}-nome`} label="Nome" error={errors.nome?.message} {...form.register("nome")} />
                <TextField id={`${contact.id}-cargo`} label="Cargo" error={errors.cargo?.message} {...form.register("cargo")} />
            </div>
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                Celular e telefone vêm do {fonte}: para corrigir, altere no {fonte}.
            </p>
            <Actions pending={mutation.isPending} onCancel={onDone} />
        </motion.form>
    )
}
