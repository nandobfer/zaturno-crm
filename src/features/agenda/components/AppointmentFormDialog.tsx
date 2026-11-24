"use client"

import { useEffect, useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/crm/date-picker"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field } from "@/components/crm/field"
import { FORM_GRID, FORM_GRID_3 } from "@/components/crm/form-grid"
import { Textarea } from "@/components/ui/textarea"
import { TimePicker } from "@/components/crm/time-picker"
import { brasiliaDay } from "@/features/offers/constants"
import { useAgendaAccess } from "../hooks/useAgendaAccess"
import { useCreateAppointment, useUpdateAppointment } from "../hooks/useAppointmentMutations"
import { useAppointmentTypes } from "../hooks/useAppointmentTypes"
import { appointmentInputSchema, type AppointmentData, type AppointmentInput } from "../schemas"
import type { AppointmentDto } from "../types"
import { minutesOf, timeOf } from "../utils/brasilia-time"
import { AppointmentTypeSelect, selectableTypes } from "./AppointmentTypeSelect"
import { ClientField, type PickedClient } from "./ClientField"
import { ResponsibleField } from "./ResponsibleField"

export interface AppointmentPrefill {
    client?: PickedClient
    leadId?: string | null
    data?: string
    inicio?: string
    /** Próximo passo da visita (issue #51): tipo e fim sugeridos. */
    tipo?: string
    fim?: string
}

export type AppointmentDialogState = { mode: "create"; prefill: AppointmentPrefill } | { mode: "edit"; item: AppointmentDto } | null

/** Agendar ou editar um compromisso: tipo, cliente, data, início, fim, observações e (equipe) responsável. */
export function AppointmentFormDialog({ state, onOpenChange }: { state: AppointmentDialogState; onOpenChange: (open: boolean) => void }) {
    return (
        <Dialog open={state !== null} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-xl">{state && <AppointmentForm key={state.mode === "edit" ? state.item.id : "novo"} state={state} onClose={() => onOpenChange(false)} />}</DialogContent>
        </Dialog>
    )
}

function defaults(state: NonNullable<AppointmentDialogState>, firstType: string): AppointmentInput {
    if (state.mode === "edit") {
        const { item } = state
        return { tipo: item.tipo, clientId: item.clientId, data: item.data, inicio: item.inicio, fim: item.fim, observacoes: item.observacoes, responsavelId: null, leadId: item.leadId }
    }
    const inicio = state.prefill.inicio ?? "09:00"
    return { tipo: state.prefill.tipo ?? firstType, clientId: state.prefill.client?.id ?? "", data: state.prefill.data ?? brasiliaDay(new Date()), inicio, fim: state.prefill.fim ?? timeOf(minutesOf(inicio) + 60), observacoes: "", responsavelId: null, leadId: state.prefill.leadId ?? null }
}

function AppointmentForm({ state, onClose }: { state: NonNullable<AppointmentDialogState>; onClose: () => void }) {
    const { canSeeTeam } = useAgendaAccess()
    const types = useAppointmentTypes()
    const create = useCreateAppointment()
    const update = useUpdateAppointment()
    const editing = state.mode === "edit" ? state.item : null
    const firstType = selectableTypes(types.data ?? []).find((type) => !type.emDesenvolvimento)?.id ?? ""
    const [client, setClient] = useState<PickedClient | null>(editing ? { id: editing.clientId, nome: editing.clientNome } : (state.mode === "create" ? state.prefill.client : undefined) ?? null)
    const form = useForm<AppointmentInput, unknown, AppointmentData>({ resolver: zodResolver(appointmentInputSchema), defaultValues: defaults(state, firstType), mode: "onChange" })
    const errors = form.formState.errors
    // Os tipos chegam depois da abertura: o primeiro utilizável vira o padrão do compromisso novo.
    useEffect(() => {
        if (!form.getValues("tipo") && firstType) form.setValue("tipo", firstType)
    }, [firstType, form])
    const pending = create.isPending || update.isPending

    const submit = form.handleSubmit(async (data) => {
        const saved = editing
            ? await update.mutateAsync({ id: editing.id, data: { tipo: data.tipo, data: data.data, inicio: data.inicio, fim: data.fim, observacoes: data.observacoes ?? "" } }).catch(() => null)
            : await create.mutateAsync(data).catch(() => null)
        if (saved) onClose()
    })

    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <DialogHeader>
                <DialogTitle>{editing ? "Editar compromisso" : "Agendar compromisso"}</DialogTitle>
                <DialogDescription className="wrap-anywhere">{editing ? `${editing.tipoNome} com ${editing.clientNome}` : "O compromisso aparece na Agenda e na ficha do cliente."}</DialogDescription>
            </DialogHeader>
            <div className={FORM_GRID}>
                <Field labelClassName="text-xs font-semibold" id="compromisso-tipo" label="Tipo" error={errors.tipo?.message}>
                    <Controller control={form.control} name="tipo" render={({ field }) => <AppointmentTypeSelect id="compromisso-tipo" types={types.data ?? []} value={field.value} onChange={field.onChange} currentType={editing?.tipo} invalid={Boolean(errors.tipo)} />} />
                </Field>
                {canSeeTeam && !editing && (
                    <Field labelClassName="text-xs font-semibold" id="compromisso-responsavel" label="Responsável" error={errors.responsavelId?.message}>
                        <Controller control={form.control} name="responsavelId" render={({ field }) => <ResponsibleField id="compromisso-responsavel" value={field.value ?? null} onChange={field.onChange} invalid={Boolean(errors.responsavelId)} />} />
                    </Field>
                )}
            </div>
            <Field labelClassName="text-xs font-semibold" id="compromisso-cliente" label="Cliente" error={errors.clientId?.message}>
                <ClientField
                    value={client}
                    locked={Boolean(editing) || Boolean(state.mode === "create" && state.prefill.client)}
                    invalid={Boolean(errors.clientId)}
                    onChange={(next) => {
                        setClient(next)
                        form.setValue("clientId", next?.id ?? "", { shouldValidate: true })
                        form.setValue("leadId", null)
                    }}
                />
            </Field>
            <div className={FORM_GRID_3}>
                <Field labelClassName="text-xs font-semibold" id="compromisso-data" label="Data" error={errors.data?.message}>
                    <Controller control={form.control} name="data" render={({ field }) => <DatePicker id="compromisso-data" value={field.value} onChange={field.onChange} />} />
                </Field>
                <Field labelClassName="text-xs font-semibold" id="compromisso-inicio" label="Início" error={errors.inicio?.message}>
                    <Controller
                        control={form.control}
                        name="inicio"
                        render={({ field }) => (
                            <TimePicker
                                id="compromisso-inicio"
                                value={field.value}
                                step={15}
                                onChange={(value) => {
                                    field.onChange(value)
                                    void form.trigger("fim")
                                }}
                            />
                        )}
                    />
                </Field>
                <Field labelClassName="text-xs font-semibold" id="compromisso-fim" label="Fim" error={errors.fim?.message}>
                    <Controller control={form.control} name="fim" render={({ field }) => <TimePicker id="compromisso-fim" value={field.value} step={15} onChange={field.onChange} />} />
                </Field>
            </div>
            <Field labelClassName="text-xs font-semibold" id="compromisso-observacoes" label="Observações" error={errors.observacoes?.message}>
                <Textarea id="compromisso-observacoes" maxLength={1000} placeholder="Ex.: levar o catálogo novo" {...form.register("observacoes")} />
            </Field>
            <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="submit" disabled={pending}>
                    {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    {editing ? "Salvar" : "Agendar"}
                </Button>
            </DialogFooter>
        </form>
    )
}
