"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2, UserPlus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { PhoneInput } from "@/components/crm/phone-input"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { newConversationContactSchema, type NewConversationContactData, type NewConversationContactInput } from "@/features/clients/schemas"
import { useAddConversationContact } from "../../hooks/useNewConversationData"
import { Field } from "@/components/crm/field"

const PHONE_ERRORS = new Set(["CELULAR_TAKEN", "CELULAR_TAKEN_COMPANY", "NOT_WHATSAPP", "PHONE_REQUIRED"])

interface NewContactFormProps {
    clientId: string
    onCreated: (contactId: string) => void
    onCancel: () => void
}

/** "+ Novo número": nome e celular de WhatsApp (o mesmo schema da API), já selecionado ao salvar. */
export function NewContactForm({ clientId, onCreated, onCancel }: NewContactFormProps) {
    const add = useAddConversationContact(clientId)
    const form = useForm<NewConversationContactInput, unknown, NewConversationContactData>({
        resolver: zodResolver(newConversationContactSchema),
        defaultValues: { nome: "", cargo: "", celular: "" },
        mode: "onChange",
    })
    const { errors } = form.formState

    const submit = form.handleSubmit(async (data) => {
        const result = await add.mutateAsync(data).catch((error: unknown) => {
            const message = apiErrorMessage(error, "Não foi possível cadastrar o contato")
            if (PHONE_ERRORS.has(apiErrorCode(error) ?? "")) form.setError("celular", { message })
            else toast.error(message)
            return null
        })
        if (!result) return
        toast.success(result.vinculado ? "Contato vinculado ao cliente: a conversa existente veio junto" : "Contato adicionado")
        onCreated(result.contactId)
    })

    return (
        <form onSubmit={(event) => void submit(event)} className="space-y-3 rounded-lg border border-border bg-muted/30 p-3" noValidate aria-label="Novo número">
            <div className={FORM_GRID}>
                <Field id="novo-contato-nome" label="Nome" error={errors.nome?.message} className="space-y-1">
                    <Input id="novo-contato-nome" autoFocus aria-invalid={Boolean(errors.nome)} {...form.register("nome")} />
                </Field>
                <Field id="novo-contato-celular" label="Celular (WhatsApp)" error={errors.celular?.message} className="space-y-1">
                    <PhoneInput id="novo-contato-celular" placeholder="(41) 99999-0000" aria-invalid={Boolean(errors.celular)} {...form.register("celular")} />
                </Field>
            </div>
            <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={add.isPending}>
                    Cancelar
                </Button>
                <Button type="submit" size="sm" disabled={add.isPending}>
                    {add.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />} Salvar contato
                </Button>
            </div>
        </form>
    )
}
