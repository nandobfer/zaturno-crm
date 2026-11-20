"use client"

import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { OptionTabs } from "@/components/crm/option-tabs"
import { FormToggleCard } from "@/components/crm/toggle-card"
import { Field } from "@/components/crm/field"
import { GOAL_VALUE_TYPES, GOAL_VALUE_TYPE_LABEL } from "@/features/goal-types/constants"
import { goalTypeInputSchema, type GoalTypeData, type GoalTypeInput } from "@/features/goal-types/schemas"
import type { GoalTypeDto } from "@/features/goal-types/types"

interface GoalTypeDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Tipo em edição; `null` cria um novo. */
    goalType: GoalTypeDto | null
    saving: boolean
    onSubmit: (data: GoalTypeData) => Promise<boolean>
}

const TYPE_OPTIONS = GOAL_VALUE_TYPES.map((value) => ({ value, label: GOAL_VALUE_TYPE_LABEL[value] }))

/** Inclui ou edita um tipo de meta: nome e tipo do valor (nos tipos padrão, só o nome e o ativo mudam). */
export function GoalTypeDialog({ open, onOpenChange, goalType, saving, onSubmit }: GoalTypeDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                {open && <GoalTypeForm goalType={goalType} saving={saving} onSubmit={onSubmit} onClose={() => onOpenChange(false)} />}
            </DialogContent>
        </Dialog>
    )
}

function GoalTypeForm({ goalType, saving, onSubmit, onClose }: Omit<GoalTypeDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
    const form = useForm<GoalTypeInput, unknown, GoalTypeData>({
        resolver: zodResolver(goalTypeInputSchema),
        defaultValues: goalType ? { nome: goalType.nome, tipoValor: goalType.tipoValor, ativo: goalType.ativo } : { nome: "", tipoValor: "numero", ativo: true },
        mode: "onChange",
    })
    const errors = form.formState.errors
    const submit = form.handleSubmit(async (data) => {
        if (await onSubmit(data)) onClose()
    })

    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <DialogHeader>
                <DialogTitle>{goalType ? "Editar tipo de meta" : "Novo tipo de meta"}</DialogTitle>
                <DialogDescription>{goalType?.padrao ? "Meta padrão: o realizado é calculado pelo CRM, por isso o tipo do valor não muda." : "O realizado deste tipo de meta é informado na campanha."}</DialogDescription>
            </DialogHeader>
            <Field labelClassName="text-xs font-semibold" id="tipo-meta-nome" label="Nome" error={errors.nome?.message}>
                <Input id="tipo-meta-nome" autoComplete="off" placeholder="Ex.: Meta de visitas" {...form.register("nome")} />
            </Field>
            <Field labelClassName="text-xs font-semibold" id="tipo-meta-valor" label="Tipo do valor" error={errors.tipoValor?.message}>
                <Controller
                    control={form.control}
                    name="tipoValor"
                    render={({ field }) => <OptionTabs id="tipo-meta-valor" aria-label="Tipo do valor" options={TYPE_OPTIONS} value={field.value} onChange={field.onChange} disabled={goalType?.padrao} />}
                />
            </Field>
            <FormToggleCard control={form.control} name="ativo" id="tipo-meta-ativo" label="Tipo de meta ativo" description="Inativo não aparece nas campanhas novas; as campanhas que já usam continuam mostrando a meta." />
            <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="submit" disabled={saving}>
                    {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    {goalType ? "Salvar" : "Incluir tipo de meta"}
                </Button>
            </DialogFooter>
        </form>
    )
}
