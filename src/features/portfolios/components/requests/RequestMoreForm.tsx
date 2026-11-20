"use client"

import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2, MapPin, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/crm/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { FORM_GRID } from "@/components/crm/form-grid"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import { MOTIVO_MAX } from "../../constants"
import { requestMoreSchema, type RequestMoreData, type RequestMoreInput } from "../../schemas"
import { useRequestCities, useRequestMoreClients } from "../../hooks/usePortfolioRequests"

/** "Pedir mais clientes" (issue #88): motivo (obrigatório), quantidade e cidades de preferência. */
export function RequestMoreForm({ onSent }: { onSent?: () => void }) {
    const cities = useRequestCities()
    const send = useRequestMoreClients()
    const form = useForm<RequestMoreInput, unknown, RequestMoreData>({ resolver: zodResolver(requestMoreSchema), defaultValues: { motivo: "", quantidade: null, cidades: [] }, mode: "onChange" })
    const motivo = useWatch({ control: form.control, name: "motivo" }) ?? ""
    const { errors } = form.formState

    const submit = form.handleSubmit(async (values) => {
        const sent = await send.mutateAsync(values).catch(() => null)
        if (sent) {
            form.reset({ motivo: "", quantidade: null, cidades: [] })
            onSent?.()
        }
    })

    return (
        <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4" aria-label="Pedir mais clientes">
            <Field labelClassName="text-xs font-semibold" id="request-more-reason" label="Motivo" error={errors.motivo?.message}>
                <Textarea id="request-more-reason" rows={3} placeholder="Ex.: minha carteira ficou pequena depois da troca de filial" {...form.register("motivo")} />
                <p className="text-right text-xs tabular-nums text-muted-foreground">
                    {motivo.trim().length}/{MOTIVO_MAX}
                </p>
            </Field>
            <div className={FORM_GRID}>
                <Field labelClassName="text-xs font-semibold" id="request-more-quantity" label="Quantidade (opcional)" error={errors.quantidade?.message}>
                    <Input
                        id="request-more-quantity"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={500}
                        step={1}
                        {...form.register("quantidade", { setValueAs: (value: string) => (value === "" || value === null ? null : Number(value)) })}
                    />
                </Field>
                <Field labelClassName="text-xs font-semibold" id="request-more-cities" label="Cidades de preferência (opcional)" error={errors.cidades?.message}>
                    <Controller
                        control={form.control}
                        name="cidades"
                        render={({ field }) => (
                            <CadastroMultiSelect
                                options={(cities.data ?? []).map((city) => ({ value: city, label: city }))}
                                selected={field.value ?? []}
                                onSelect={field.onChange}
                                placeholder={cities.isLoading ? "Carregando cidades…" : "Qualquer cidade"}
                                icon={MapPin}
                                searchable
                                searchPlaceholder="Buscar cidade..."
                            />
                        )}
                    />
                </Field>
            </div>
            <div className="flex justify-end">
                <Button type="submit" disabled={send.isPending || !form.formState.isValid}>
                    {send.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Send className="mr-2 h-4 w-4" aria-hidden />}
                    Enviar pedido
                </Button>
            </div>
        </form>
    )
}
