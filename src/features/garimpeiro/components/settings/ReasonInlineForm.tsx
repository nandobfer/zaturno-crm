"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { Ban, Pencil } from "lucide-react"
import { TextArea } from "@/components/zaturno/textarea"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { REASON_TEXT_MAX } from "../../constants"
import { toastFormError, useCreateReason, useUpdateReason } from "../../hooks/useGarimpeiro"
import { reasonInputSchema, type ReasonInput } from "../../schemas"
import type { GarimpeiroReasonDto } from "../../types"
import { InlineRowForm } from "./inline/InlineRowForm"

/**
 * Motivo de desqualificação cadastrado ou editado no lugar da linha (ZC-52), no mesmo casco dos critérios. Texto
 * repetido de um motivo ativo volta do servidor (409) e aparece sob o campo, sem criar duplicado.
 */
export function ReasonInlineForm({ reason, layoutId, onDone, onCancel }: { reason: GarimpeiroReasonDto | null; layoutId?: string; onDone: () => void; onCancel: () => void }) {
    const create = useCreateReason()
    const update = useUpdateReason()
    const form = useForm<ReasonInput>({ resolver: zodResolver(reasonInputSchema), mode: "onChange", defaultValues: { texto: reason?.texto ?? "" } })
    const { errors, isValid, isDirty } = form.formState
    const pending = create.isPending || update.isPending

    const submit = form.handleSubmit((input) => {
        const options = {
            onSuccess: onDone,
            onError: (error: unknown) => {
                if (!applyServerFieldErrors(form.setError, error, ["texto"])) toastFormError(error, "Não foi possível salvar o motivo.")
            },
        }
        if (reason) update.mutate({ id: reason.id, texto: input.texto }, options)
        else create.mutate(input, options)
    })

    return (
        <InlineRowForm
            icon={reason ? <Pencil /> : <Ban />}
            title={reason ? "Editando motivo" : "Novo motivo"}
            hint={reason ? "Os leads já barrados por ele passam a mostrar o texto novo." : "O agente passa a evitar empresas assim nas próximas execuções."}
            pending={pending}
            canSubmit={isValid && isDirty}
            submitLabel={reason ? "Salvar motivo" : "Cadastrar motivo"}
            layoutId={layoutId}
            onSubmit={() => void submit()}
            onCancel={onCancel}
            className="mb-2"
        >
            <TextArea
                id={reason ? `reason-texto-${reason.id}` : "reason-texto"}
                label="Motivo"
                placeholder="Ex.: Empresa que não vende para o nosso público"
                helperText="Escreva o que faz a empresa não servir como cliente. Ex.: Rede de franquias com compra centralizada; Revenda só pela internet."
                rows={2}
                maxLength={REASON_TEXT_MAX}
                showCount
                isRequired
                error={errors.texto?.message}
                {...form.register("texto")}
            />
        </InlineRowForm>
    )
}
