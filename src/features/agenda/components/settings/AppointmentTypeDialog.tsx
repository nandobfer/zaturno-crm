"use client"

import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ColorTokenSelect } from "@/components/crm/color-token-select"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field } from "@/components/crm/field"
import { Input } from "@/components/ui/input"
import { FormToggleCard } from "@/components/crm/toggle-card"
import { appointmentTypeInputSchema, type AppointmentTypeData, type AppointmentTypeInput } from "../../schemas"
import type { AppointmentTypeDto } from "../../types"

interface AppointmentTypeDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Tipo em edição; `null` cria um novo. */
    appointmentType: AppointmentTypeDto | null
    saving: boolean
    onSubmit: (data: AppointmentTypeData) => Promise<boolean>
}

/** Inclui ou edita um tipo de compromisso da empresa: nome, cor e ativo. */
export function AppointmentTypeDialog({ open, onOpenChange, appointmentType, saving, onSubmit }: AppointmentTypeDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                {open && <AppointmentTypeForm appointmentType={appointmentType} saving={saving} onSubmit={onSubmit} onClose={() => onOpenChange(false)} />}
            </DialogContent>
        </Dialog>
    )
}

function AppointmentTypeForm({ appointmentType, saving, onSubmit, onClose }: Omit<AppointmentTypeDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
    const form = useForm<AppointmentTypeInput, unknown, AppointmentTypeData>({
        resolver: zodResolver(appointmentTypeInputSchema),
        defaultValues: appointmentType ? { nome: appointmentType.nome, cor: appointmentType.cor, ativo: appointmentType.ativo } : { nome: "", cor: "violeta", ativo: true },
        mode: "onChange",
    })
    const errors = form.formState.errors
    const submit = form.handleSubmit(async (data) => {
        if (await onSubmit(data)) onClose()
    })

    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <DialogHeader>
                <DialogTitle>{appointmentType ? "Editar tipo de compromisso" : "Novo tipo de compromisso"}</DialogTitle>
                <DialogDescription>O tipo aparece na Agenda com a cor escolhida.</DialogDescription>
            </DialogHeader>
            <Field labelClassName="text-xs font-semibold" id="tipo-compromisso-nome" label="Nome" error={errors.nome?.message}>
                <Input id="tipo-compromisso-nome" autoComplete="off" placeholder="Ex.: Demonstração" {...form.register("nome")} />
            </Field>
            <Field labelClassName="text-xs font-semibold" id="tipo-compromisso-cor" label="Cor" error={errors.cor?.message}>
                <Controller control={form.control} name="cor" render={({ field }) => <ColorTokenSelect id="tipo-compromisso-cor" aria-label="Cor do tipo de compromisso" value={field.value} onChange={field.onChange} />} />
            </Field>
            <FormToggleCard control={form.control} name="ativo" id="tipo-compromisso-ativo" label="Tipo ativo" description="Inativo não aparece em compromissos novos; os que já usam continuam com ele." />
            <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="submit" disabled={saving}>
                    {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    {appointmentType ? "Salvar" : "Incluir tipo"}
                </Button>
            </DialogFooter>
        </form>
    )
}
