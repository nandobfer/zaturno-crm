"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/crm/field"
import { createInstanceSchema, type CreateInstanceInput } from "@/features/whatsapp/evolution/schemas"

/** Etapa 1: o rótulo da instância (mesmo schema da rota, validado enquanto digita). Avançar cria a instância. */
export function LabelStep({ pending, onSubmit }: { pending: boolean; onSubmit: (input: CreateInstanceInput) => void }) {
    const form = useForm<CreateInstanceInput>({ resolver: zodResolver(createInstanceSchema), defaultValues: { rotulo: "" }, mode: "onChange" })
    const submit = form.handleSubmit(onSubmit)
    return (
        <form onSubmit={(event) => void submit(event)} className="space-y-4" noValidate id="instance-label-form">
            <Field labelClassName="text-xs font-semibold" id="instance-label" label="Rótulo da instância" hint="Ex.: Comercial, Pós-venda" error={form.formState.errors.rotulo?.message}>
                <Input id="instance-label" maxLength={60} autoComplete="off" autoFocus {...form.register("rotulo")} />
            </Field>
            <div className="flex justify-end">
                <Button type="submit" disabled={pending || !form.formState.isValid}>
                    {pending && <Loader2 className="animate-spin" aria-hidden />} Criar instância
                </Button>
            </div>
        </form>
    )
}
