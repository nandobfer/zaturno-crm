"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { z } from "zod"
import { SendHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { ctaUrlMessageSchema, locationRequestMessageSchema, type SendMessageInput } from "../../../schemas"
import { Field } from "@/components/crm/field"
import { Textarea } from "@/components/ui/textarea"
import { InteractivePreview } from "./InteractivePreview"

type CtaForm = z.input<typeof ctaUrlMessageSchema>

/** Botão com link (`interactive_cta_url`). */
export function CtaUrlForm({ onSend }: { onSend: (input: SendMessageInput) => void }) {
    const form = useForm<CtaForm, unknown, z.output<typeof ctaUrlMessageSchema>>({
        resolver: zodResolver(ctaUrlMessageSchema),
        defaultValues: { tipo: "interactive_cta_url", texto: "", botaoTexto: "", url: "" },
        mode: "onChange",
    })
    const { register, formState, watch, handleSubmit } = form
    const values = watch()
    const errors = formState.errors
    return (
        <form onSubmit={handleSubmit(onSend)} className="space-y-4" noValidate>
            <div className={FORM_GRID}>
                <Field id="cta-texto" label="Mensagem" error={errors.texto?.message} className="sm:col-span-2">
                    <Textarea id="cta-texto" className="min-h-20 bg-background" maxLength={1024} {...register("texto")} />
                </Field>
                <Field id="cta-botao" label="Texto do botão" error={errors.botaoTexto?.message}>
                    <Input id="cta-botao" maxLength={20} placeholder="Ex.: Ver proposta" {...register("botaoTexto")} />
                </Field>
                <Field id="cta-url" label="Link" error={errors.url?.message}>
                    <Input id="cta-url" type="url" placeholder="https://" {...register("url")} />
                </Field>
                <Field id="cta-cabecalho" label="Cabeçalho (opcional)" error={errors.cabecalho?.message}>
                    <Input id="cta-cabecalho" maxLength={60} {...register("cabecalho")} />
                </Field>
                <Field id="cta-rodape" label="Rodapé (opcional)" error={errors.rodape?.message}>
                    <Input id="cta-rodape" maxLength={60} {...register("rodape")} />
                </Field>
            </div>
            <InteractivePreview header={values.cabecalho} body={values.texto} footer={values.rodape} action={{ kind: "link", label: values.botaoTexto ?? "" }} />
            <div className="flex justify-end">
                <Button type="submit" disabled={!formState.isValid}>
                    <SendHorizontal aria-hidden /> Enviar
                </Button>
            </div>
        </form>
    )
}

type LocationRequestForm = z.input<typeof locationRequestMessageSchema>

/** Pedido de localização: a resposta do cliente chega como localização na conversa. */
export function LocationRequestForm({ onSend }: { onSend: (input: SendMessageInput) => void }) {
    const form = useForm<LocationRequestForm, unknown, z.output<typeof locationRequestMessageSchema>>({
        resolver: zodResolver(locationRequestMessageSchema),
        defaultValues: { tipo: "location_request", texto: "Pode nos enviar a sua localização?" },
        mode: "onChange",
    })
    const { register, formState, watch, handleSubmit } = form
    return (
        <form onSubmit={handleSubmit(onSend)} className="space-y-4" noValidate>
            <Field id="locreq-texto" label="Mensagem" error={formState.errors.texto?.message} hint="O cliente vê o botão “Enviar localização”.">
                <Textarea id="locreq-texto" className="min-h-20 bg-background" maxLength={1024} {...register("texto")} />
            </Field>
            <InteractivePreview body={watch("texto")} action={{ kind: "location", label: "Enviar localização" }} />
            <div className="flex justify-end">
                <Button type="submit" disabled={!formState.isValid}>
                    <SendHorizontal aria-hidden /> Enviar
                </Button>
            </div>
        </form>
    )
}
