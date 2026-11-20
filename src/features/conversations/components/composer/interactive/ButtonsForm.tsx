"use client"

import { useFieldArray, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { z } from "zod"
import { Plus, SendHorizontal, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { randomId } from "@/lib/random-id"
import { buttonsMessageSchema, type SendMessageInput } from "../../../schemas"
import { Field } from "@/components/crm/field"
import { Textarea } from "@/components/ui/textarea"
import { InteractivePreview } from "./InteractivePreview"

type Form = z.input<typeof buttonsMessageSchema>

/** Botões de resposta (o canal de envio decide: 1–3 botões, 4–10 lista — AGENTS.md §7). */
export function ButtonsForm({ onSend }: { onSend: (input: SendMessageInput) => void }) {
    const form = useForm<Form, unknown, z.output<typeof buttonsMessageSchema>>({
        resolver: zodResolver(buttonsMessageSchema),
        defaultValues: { tipo: "interactive_buttons", texto: "", botoes: [{ id: randomId(), title: "" }] },
        mode: "onChange",
    })
    const { register, control, formState, watch, handleSubmit } = form
    const buttons = useFieldArray({ control, name: "botoes" })
    const values = watch()
    const errors = formState.errors
    return (
        <form onSubmit={handleSubmit(onSend)} className="space-y-4" noValidate>
            <div className={FORM_GRID}>
                <Field id="btn-cabecalho" label="Cabeçalho (opcional)" error={errors.cabecalho?.message}>
                    <Input id="btn-cabecalho" maxLength={60} {...register("cabecalho")} />
                </Field>
                <Field id="btn-rodape" label="Rodapé (opcional)" error={errors.rodape?.message}>
                    <Input id="btn-rodape" maxLength={60} {...register("rodape")} />
                </Field>
                <Field id="btn-texto" label="Mensagem" error={errors.texto?.message} className="sm:col-span-2">
                    <Textarea id="btn-texto" className="min-h-20 bg-background" maxLength={1024} {...register("texto")} />
                </Field>
            </div>
            <div className="space-y-2">
                <p className="text-sm font-medium">Botões</p>
                {buttons.fields.map((field, index) => (
                    <div key={field.id} className="flex items-start gap-2">
                        <Field id={`btn-${index}`} label={`Botão ${index + 1}`} error={errors.botoes?.[index]?.title?.message} className="flex-1">
                            <Input id={`btn-${index}`} maxLength={20} placeholder="Até 20 caracteres" {...register(`botoes.${index}.title`)} />
                        </Field>
                        {buttons.fields.length > 1 && (
                            <button type="button" onClick={() => buttons.remove(index)} className="mt-7 rounded p-1.5 text-muted-foreground hover:text-destructive" aria-label={`Remover botão ${index + 1}`}>
                                <Trash2 className="h-4 w-4" aria-hidden />
                            </button>
                        )}
                    </div>
                ))}
                {buttons.fields.length < 10 && (
                    <Button type="button" size="sm" variant="outline" onClick={() => buttons.append({ id: randomId(), title: "" })}>
                        <Plus aria-hidden /> Adicionar botão
                    </Button>
                )}
                <p className="text-xs text-muted-foreground">Com 1 a 3 opções o cliente vê botões; com 4 a 10, uma lista (decidido pelo canal de envio).</p>
            </div>
            <InteractivePreview header={values.cabecalho} body={values.texto} footer={values.rodape} buttons={(values.botoes ?? []).map((button) => button.title)} />
            <div className="flex justify-end">
                <Button type="submit" disabled={!formState.isValid}>
                    <SendHorizontal aria-hidden /> Enviar
                </Button>
            </div>
        </form>
    )
}
