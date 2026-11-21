"use client"

import { useEffect, useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { motion } from "framer-motion"
import { KeyRound, Loader2, Phone } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { whatsAppNumberSchema, type WhatsAppNumberFormData, type WhatsAppNumberFormInput } from "@/features/whatsapp/numbers/schemas"
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { useSaveWhatsAppNumber } from "../../../hooks/useWhatsAppSettings"
import { rejectedField } from "../field-errors"
import { numberTitle } from "./number-format"
import { SwapNumberDialog } from "./SwapNumberDialog"

const SWAP_REQUIRED = "NUMBER_SWAP_CONFIRMATION_REQUIRED"

const initialValues = (number: WhatsAppNumberDto | null): WhatsAppNumberFormInput => ({
    wabaId: number?.wabaId ?? "",
    phoneNumberId: number?.phoneNumberId ?? "",
    appId: number?.appId ?? "",
    accessToken: "",
    appSecret: "",
    twoStepPin: "",
    confirmarTroca: false,
})

interface NumberFormDialogProps {
    open: boolean
    /** Número atual (troca de credenciais/número) ou `null` (primeiro cadastro). */
    number: WhatsAppNumberDto | null
    onOpenChange: (open: boolean) => void
}

/**
 * Cadastro ou troca do número da empresa: WABA ID, Phone number ID, Meta App (App ID + App Secret),
 * token (system user) emitido para esse app e PIN de duas etapas. O servidor valida na Meta; a
 * recusa aparece no campo apontado. Segredos nunca voltam: vazio mantém o atual.
 */
export function NumberFormDialog({ open, number, onOpenChange }: NumberFormDialogProps) {
    const { isVisible, panelProps } = useDialogPresence(open)
    const save = useSaveWhatsAppNumber()
    const [pendingSwap, setPendingSwap] = useState<WhatsAppNumberFormData | null>(null)
    const form = useForm<WhatsAppNumberFormInput, unknown, WhatsAppNumberFormData>({ resolver: zodResolver(whatsAppNumberSchema), defaultValues: initialValues(number), mode: "onChange" })
    const errors = form.formState.errors
    const editing = number !== null
    const keep = editing ? " (vazio mantém o atual)" : ""

    useEffect(() => {
        if (open) form.reset(initialValues(number))
    }, [open, number, form])

    const send = async (data: WhatsAppNumberFormData) => {
        try {
            await save.mutateAsync(data)
            toast.success(editing ? "Número atualizado e validado na Meta." : "Número cadastrado e validado na Meta.")
            onOpenChange(false)
        } catch (error) {
            if (apiErrorCode(error) === SWAP_REQUIRED) return setPendingSwap(data)
            const message = apiErrorMessage(error, editing ? "Não foi possível atualizar o número." : "Não foi possível cadastrar o número.")
            const field = rejectedField(error)
            if (field) form.setError(field, { type: "server", message }, { shouldFocus: true })
            toast.error(message)
        }
    }

    const submit = form.handleSubmit((data) => send({ ...data, confirmarTroca: false }))

    if (!isVisible) return null

    return (
        <>
            <Dialog open={isVisible} onOpenChange={onOpenChange}>
                <DialogContent className="max-w-lg overflow-hidden rounded-2xl p-0">
                    <motion.div {...panelProps} className="flex flex-col">
                        <DialogHeader className="border-b px-6 py-4">
                            <DialogTitle className="flex items-center gap-2 text-lg">
                                {editing ? <KeyRound className="h-5 w-5 text-primary" aria-hidden /> : <Phone className="h-5 w-5 text-primary" aria-hidden />}
                                {editing && number ? numberTitle(number) : "Cadastrar número"}
                            </DialogTitle>
                            <DialogDescription>
                                {editing
                                    ? "Dados novos são validados na Meta antes de substituir os atuais. Deixe token, App Secret e PIN vazios para manter os atuais."
                                    : "Informe os dados do número na Meta. O token precisa ter sido emitido para este Meta App, com as permissões whatsapp_business_messaging e whatsapp_business_management."}
                            </DialogDescription>
                        </DialogHeader>
                        <form onSubmit={(event) => void submit(event)} className="flex flex-col" noValidate>
                            <div className={`${FORM_GRID} px-6 py-4`}>
                                <Field labelClassName="text-xs font-semibold" id="waba-id" label="WABA ID" error={errors.wabaId?.message}>
                                    <Input id="waba-id" inputMode="numeric" autoComplete="off" {...form.register("wabaId")} />
                                </Field>
                                <Field labelClassName="text-xs font-semibold" id="phone-number-id" label="Phone number ID" error={errors.phoneNumberId?.message}>
                                    <Input id="phone-number-id" inputMode="numeric" autoComplete="off" {...form.register("phoneNumberId")} />
                                </Field>
                                <Field labelClassName="text-xs font-semibold" id="app-id" label="App ID" error={errors.appId?.message}>
                                    <Input id="app-id" inputMode="numeric" autoComplete="off" {...form.register("appId")} />
                                </Field>
                                <Field labelClassName="text-xs font-semibold" id="app-secret" label={`App Secret${keep}`} error={errors.appSecret?.message}>
                                    <Input id="app-secret" type="password" autoComplete="off" {...form.register("appSecret")} />
                                </Field>
                                <Field labelClassName="text-xs font-semibold" id="access-token" label={`Token de acesso${keep}`} error={errors.accessToken?.message}>
                                    <Input id="access-token" type="password" autoComplete="off" {...form.register("accessToken")} />
                                </Field>
                                <Field
                                    labelClassName="text-xs font-semibold"
                                    id="two-step-pin"
                                    label={`PIN de duas etapas${editing ? keep : " (opcional)"}`}
                                    hint="6 dígitos. Usado para registrar o número na Cloud API."
                                    error={errors.twoStepPin?.message}
                                >
                                    <Input id="two-step-pin" type="password" inputMode="numeric" maxLength={6} autoComplete="off" {...form.register("twoStepPin")} />
                                </Field>
                            </div>
                            <DialogFooter className="gap-2 border-t px-6 py-4">
                                <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
                                    Cancelar
                                </Button>
                                <Button type="submit" disabled={save.isPending}>
                                    {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                                    {editing ? "Validar e salvar" : "Validar e cadastrar"}
                                </Button>
                            </DialogFooter>
                        </form>
                    </motion.div>
                </DialogContent>
            </Dialog>
            <SwapNumberDialog
                open={pendingSwap !== null}
                pending={save.isPending}
                onCancel={() => setPendingSwap(null)}
                onConfirm={() => {
                    const data = pendingSwap
                    setPendingSwap(null)
                    if (data) void send({ ...data, confirmarTroca: true })
                }}
            />
        </>
    )
}
