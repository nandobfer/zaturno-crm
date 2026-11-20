"use client"

import { useFieldArray, useForm, type Control, type UseFormRegister, type FieldErrors } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { z } from "zod"
import { Plus, SendHorizontal, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FORM_GRID, FORM_GRID_COMPACT } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { randomId } from "@/lib/random-id"
import { listMessageSchema, type SendMessageInput } from "../../../schemas"
import { Field, FieldMessage } from "@/components/crm/field"
import { Textarea } from "@/components/ui/textarea"
import { InteractivePreview } from "./InteractivePreview"

type Form = z.input<typeof listMessageSchema>

const newRow = () => ({ id: randomId(), titulo: "", descricao: "" })

function SectionRows({ control, register, errors, section, canAdd }: { control: Control<Form>; register: UseFormRegister<Form>; errors: FieldErrors<Form>; section: number; canAdd: boolean }) {
    const rows = useFieldArray({ control, name: `secoes.${section}.opcoes` })
    return (
        <div className="space-y-2">
            {rows.fields.map((field, index) => (
                <div key={field.id} className="flex items-start gap-2">
                    <div className={`${FORM_GRID_COMPACT} flex-1`}>
                        <Field id={`list-${section}-${index}-titulo`} label={`Opção ${index + 1}`} error={errors.secoes?.[section]?.opcoes?.[index]?.titulo?.message}>
                            <Input id={`list-${section}-${index}-titulo`} maxLength={24} {...register(`secoes.${section}.opcoes.${index}.titulo`)} />
                        </Field>
                        <Field id={`list-${section}-${index}-descricao`} label="Descrição (opcional)" error={errors.secoes?.[section]?.opcoes?.[index]?.descricao?.message}>
                            <Input id={`list-${section}-${index}-descricao`} maxLength={72} {...register(`secoes.${section}.opcoes.${index}.descricao`)} />
                        </Field>
                    </div>
                    {rows.fields.length > 1 && (
                        <button type="button" onClick={() => rows.remove(index)} className="mt-7 rounded p-1.5 text-muted-foreground hover:text-destructive" aria-label={`Remover opção ${index + 1}`}>
                            <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                    )}
                </div>
            ))}
            {canAdd && (
                <Button type="button" size="sm" variant="ghost" onClick={() => rows.append(newRow())}>
                    <Plus aria-hidden /> Adicionar opção
                </Button>
            )}
        </div>
    )
}

/** Lista com seções (até 10 opções no total). A escolha volta como resposta de botão. */
export function ListForm({ onSend }: { onSend: (input: SendMessageInput) => void }) {
    const form = useForm<Form, unknown, z.output<typeof listMessageSchema>>({
        resolver: zodResolver(listMessageSchema),
        defaultValues: { tipo: "interactive_list", texto: "", botaoLista: "Ver opções", secoes: [{ titulo: "", opcoes: [newRow()] }] },
        mode: "onChange",
    })
    const { register, control, formState, watch, handleSubmit } = form
    const sections = useFieldArray({ control, name: "secoes" })
    const values = watch()
    const total = (values.secoes ?? []).reduce((sum, section) => sum + (section.opcoes?.length ?? 0), 0)
    const errors = formState.errors
    const rootError = (errors.secoes as { root?: { message?: string }; message?: string } | undefined)?.root?.message ?? (errors.secoes as { message?: string } | undefined)?.message
    return (
        <form onSubmit={handleSubmit(onSend)} className="space-y-4" noValidate>
            <div className={FORM_GRID}>
                <Field id="list-cabecalho" label="Cabeçalho (opcional)" error={errors.cabecalho?.message}>
                    <Input id="list-cabecalho" maxLength={60} {...register("cabecalho")} />
                </Field>
                <Field id="list-botao" label="Texto do botão" error={errors.botaoLista?.message}>
                    <Input id="list-botao" maxLength={20} {...register("botaoLista")} />
                </Field>
                <Field id="list-texto" label="Mensagem" error={errors.texto?.message} className="sm:col-span-2">
                    <Textarea id="list-texto" className="min-h-20 bg-background" maxLength={4096} {...register("texto")} />
                </Field>
                <Field id="list-rodape" label="Rodapé (opcional)" error={errors.rodape?.message} className="sm:col-span-2">
                    <Input id="list-rodape" maxLength={60} {...register("rodape")} />
                </Field>
            </div>
            {sections.fields.map((field, index) => (
                <fieldset key={field.id} className="space-y-2 rounded-lg border border-border p-3">
                    <div className="flex items-start gap-2">
                        <Field id={`list-secao-${index}`} label={`Título da seção ${index + 1}${sections.fields.length > 1 ? "" : " (opcional)"}`} error={errors.secoes?.[index]?.titulo?.message} className="flex-1">
                            <Input id={`list-secao-${index}`} maxLength={24} {...register(`secoes.${index}.titulo`)} />
                        </Field>
                        {sections.fields.length > 1 && (
                            <button type="button" onClick={() => sections.remove(index)} className="mt-7 rounded p-1.5 text-muted-foreground hover:text-destructive" aria-label={`Remover seção ${index + 1}`}>
                                <Trash2 className="h-4 w-4" aria-hidden />
                            </button>
                        )}
                    </div>
                    <SectionRows control={control} register={register} errors={errors} section={index} canAdd={total < 10} />
                </fieldset>
            ))}
            {sections.fields.length < 10 && total < 10 && (
                <Button type="button" size="sm" variant="outline" onClick={() => sections.append({ titulo: "", opcoes: [newRow()] })}>
                    <Plus aria-hidden /> Adicionar seção
                </Button>
            )}
            <p className="text-xs text-muted-foreground">{total}/10 opções</p>
            <FieldMessage message={rootError} />
            <InteractivePreview header={values.cabecalho} body={values.texto} footer={values.rodape} action={{ kind: "list", label: values.botaoLista ?? "" }} />
            <div className="flex justify-end">
                <Button type="submit" disabled={!formState.isValid}>
                    <SendHorizontal aria-hidden /> Enviar
                </Button>
            </div>
        </form>
    )
}
