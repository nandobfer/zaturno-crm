"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/crm/field"
import { apiErrorDetails, apiErrorMessage } from "@/lib/api"
import { embeddedSignupPinSchema, type EmbeddedSignupPinFormData, type EmbeddedSignupPinFormInput } from "@/features/whatsapp/numbers/schemas"
import type { EmbeddedSignupErrorDetails, EmbeddedSignupStep } from "@/features/whatsapp/embedded-signup/types"
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { useDiscardEmbeddedSignupSession, useSubmitEmbeddedSignupPin } from "../../../hooks/useWhatsAppSettings"
import { rejectedField } from "../field-errors"

interface EmbeddedSignupPinStepProps {
    sessaoId: string
    onConnected: (number: WhatsAppNumberDto) => void
    onFailed: (mensagem: string, etapa: EmbeddedSignupStep | null) => void
    onCancel: () => void
}

/**
 * PIN de duas etapas (Cadastro incorporado, ZC-81, D1): o número já tinha verificação em duas etapas definida fora do
 * Zaturno. O PIN conclui a conexão pendente; PIN errado aparece no campo e dá para tentar de novo.
 */
export function EmbeddedSignupPinStep({ sessaoId, onConnected, onFailed, onCancel }: EmbeddedSignupPinStepProps) {
    const submitPin = useSubmitEmbeddedSignupPin()
    const discard = useDiscardEmbeddedSignupSession()
    const form = useForm<EmbeddedSignupPinFormInput, unknown, EmbeddedSignupPinFormData>({ resolver: zodResolver(embeddedSignupPinSchema), defaultValues: { twoStepPin: "" }, mode: "onChange" })

    const submit = form.handleSubmit(async (data) => {
        try {
            onConnected(await submitPin.mutateAsync({ sessaoId, data }))
        } catch (error) {
            const message = apiErrorMessage(error, "Não foi possível concluir a conexão.")
            if (rejectedField(error) === "twoStepPin") return form.setError("twoStepPin", { type: "server", message }, { shouldFocus: true })
            onFailed(message, apiErrorDetails<EmbeddedSignupErrorDetails>(error)?.etapa ?? null)
        }
    })

    const cancel = () => {
        discard.mutate(sessaoId)
        onCancel()
    }

    return (
        <form onSubmit={(event) => void submit(event)} className="space-y-4" noValidate>
            <p className="text-sm text-muted-foreground">Este número já tem verificação em duas etapas. Informe o PIN de 6 dígitos para concluir a conexão.</p>
            <Field labelClassName="text-xs font-semibold" id="embedded-signup-pin" label="PIN de duas etapas" error={form.formState.errors.twoStepPin?.message}>
                <Input id="embedded-signup-pin" type="password" inputMode="numeric" maxLength={6} autoComplete="off" autoFocus {...form.register("twoStepPin")} />
            </Field>
            <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={cancel} disabled={submitPin.isPending}>
                    Cancelar
                </Button>
                <Button type="submit" disabled={submitPin.isPending}>
                    {submitPin.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    Concluir
                </Button>
            </div>
        </form>
    )
}
