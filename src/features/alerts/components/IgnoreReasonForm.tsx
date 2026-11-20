"use client"

import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { footerClasses } from "@/components/zaturno/modal"
import { RadioGroup } from "@/components/zaturno/radio-group"
import { TextArea } from "@/components/zaturno/textarea"
import { cn } from "@/lib/zaturno/utils"
import { IGNORE_DETAIL_MAX, IGNORE_REASONS, IGNORE_REASON_LABELS } from "../constants"
import { ignoreAlertSchema, type IgnoreAlertData, type IgnoreAlertInput } from "../schemas"

const REASON_OPTIONS = IGNORE_REASONS.map((reason) => ({ value: reason, label: IGNORE_REASON_LABELS[reason] }))

interface IgnoreReasonFormProps {
    confirmLabel: string
    pending?: boolean
    onCancel: () => void
    onConfirm: (data: IgnoreAlertData) => void
}

/**
 * Motivo e Detalhe do Ignorar (um alerta ou em lote, #287), com o mesmo schema da API e o rodapé do Modal
 * (os campos e os botões são do mesmo formulário).
 */
export function IgnoreReasonForm({ confirmLabel, pending = false, onCancel, onConfirm }: IgnoreReasonFormProps) {
    const form = useForm<IgnoreAlertInput, unknown, IgnoreAlertData>({ resolver: zodResolver(ignoreAlertSchema), defaultValues: { detalhe: "" }, mode: "onChange" })
    const errors = form.formState.errors
    const submit = form.handleSubmit(onConfirm)
    return (
        <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-200">
            <Controller
                control={form.control}
                name="motivo"
                render={({ field }) => (
                    <RadioGroup
                        label="Motivo"
                        required
                        name={field.name}
                        options={REASON_OPTIONS}
                        value={field.value ?? ""}
                        onValueChange={(value) => {
                            field.onChange(value)
                            // O detalhe depende do motivo ("Outro" exige): revalida junto depois da primeira tentativa.
                            if (form.formState.isSubmitted) void form.trigger("detalhe")
                        }}
                        error={errors.motivo?.message}
                    />
                )}
            />
            <TextArea
                label="Detalhe"
                rows={3}
                maxLength={IGNORE_DETAIL_MAX}
                placeholder="Ex.: retorno combinado para 05/11"
                helperText="Opcional, a não ser em Outro. Fica no histórico do alerta."
                error={errors.detalhe?.message}
                {...form.register("detalhe")}
            />
            <div className={cn(footerClasses, "-mx-300")}>
                <Button onClick={onCancel} disabled={pending}>
                    Cancelar
                </Button>
                <Button type="submit" appearance="primary" isLoading={pending}>
                    {confirmLabel}
                </Button>
            </div>
        </form>
    )
}
