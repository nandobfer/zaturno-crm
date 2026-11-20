"use client"

import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/ui/button"
import { ChipInput } from "@/components/crm/chip-input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { VISIT_FIELD_TYPE_LABELS, VISIT_FIELD_TYPES, VISIT_FIELD_WITH_OPTIONS } from "../../constants"
import { visitFormFieldSchema, type VisitFormFieldData, type VisitFormFieldInput } from "../../schemas"
import { newFieldId } from "../../utils/visit-form"

interface VisitFieldDialogProps {
    /** `undefined` fecha; `null` cria um campo novo. */
    field: VisitFormFieldData | null | undefined
    onOpenChange: (open: boolean) => void
    onSave: (field: VisitFormFieldData) => void
}

/** Campo do formulário da visita (issue #51): nome, tipo, opções (escolha e múltipla escolha) e obrigatório. */
export function VisitFieldDialog({ field, onOpenChange, onSave }: VisitFieldDialogProps) {
    return (
        <Dialog open={field !== undefined} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">{field !== undefined && <FieldForm key={field?.id ?? "novo"} field={field} onSave={onSave} onClose={() => onOpenChange(false)} />}</DialogContent>
        </Dialog>
    )
}

function FieldForm({ field, onSave, onClose }: { field: VisitFormFieldData | null; onSave: (field: VisitFormFieldData) => void; onClose: () => void }) {
    const form = useForm<VisitFormFieldInput, unknown, VisitFormFieldData>({
        resolver: zodResolver(visitFormFieldSchema),
        defaultValues: field ?? { id: newFieldId(), nome: "", tipo: "texto", obrigatorio: false, opcoes: [] },
        mode: "onChange",
    })
    const tipo = useWatch({ control: form.control, name: "tipo" })
    const { errors } = form.formState
    const withOptions = VISIT_FIELD_WITH_OPTIONS.includes(tipo)
    const submit = form.handleSubmit((data) => {
        onSave({ ...data, opcoes: VISIT_FIELD_WITH_OPTIONS.includes(data.tipo) ? data.opcoes : [] })
        onClose()
    })

    return (
        <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
            <DialogHeader>
                <DialogTitle>{field ? "Editar campo" : "Novo campo"}</DialogTitle>
                <DialogDescription>O vendedor preenche no check-out da visita.</DialogDescription>
            </DialogHeader>
            <div className={FORM_GRID}>
                <Field labelClassName="text-xs font-semibold" id="visita-campo-nome" label="Nome" error={errors.nome?.message}>
                    <Input id="visita-campo-nome" autoComplete="off" placeholder="Ex.: Área plantada (ha)" {...form.register("nome")} />
                </Field>
                <Field labelClassName="text-xs font-semibold" id="visita-campo-tipo" label="Tipo" error={errors.tipo?.message}>
                    <Controller
                        control={form.control}
                        name="tipo"
                        render={({ fieldState, field: control }) => (
                            <Select value={control.value} onValueChange={control.onChange}>
                                <SelectTrigger id="visita-campo-tipo" className="h-10 w-full" aria-invalid={Boolean(fieldState.error) || undefined}>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {VISIT_FIELD_TYPES.map((value) => (
                                        <SelectItem key={value} value={value}>
                                            {VISIT_FIELD_TYPE_LABELS[value]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        )}
                    />
                </Field>
            </div>
            <AnimatePresence initial={false}>
                {withOptions && (
                    <motion.div key="opcoes" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                        <Field labelClassName="text-xs font-semibold" id="visita-campo-opcoes" label="Opções" error={errors.opcoes?.message ?? errors.opcoes?.[0]?.message} hint="Enter ou vírgula adiciona; colar uma lista separa.">
                            <Controller control={form.control} name="opcoes" render={({ field: control }) => <ChipInput id="visita-campo-opcoes" value={control.value ?? []} onChange={control.onChange} placeholder="Digite uma opção" max={30} />} />
                        </Field>
                    </motion.div>
                )}
            </AnimatePresence>
            <label className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
                <span>
                    <span className="block font-medium">Obrigatório</span>
                    <span className="block text-xs text-muted-foreground">O check-out só sai com este campo preenchido.</span>
                </span>
                <Controller control={form.control} name="obrigatorio" render={({ field: control }) => <Switch checked={control.value} onCheckedChange={control.onChange} aria-label="Obrigatório" />} />
            </label>
            <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="submit">{field ? "Salvar campo" : "Adicionar campo"}</Button>
            </DialogFooter>
        </form>
    )
}
