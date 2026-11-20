"use client"

import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { MultiAutocomplete } from "@/components/crm/multi-autocomplete"
import { FormToggleCard } from "@/components/crm/toggle-card"
import { Field } from "@/components/crm/field"
import { volumeIndicatorSchema, type VolumeIndicatorInput } from "@/features/dashboard-settings/schemas"
import type { VolumeIndicatorDto } from "@/features/dashboard-settings/types"

interface VolumeIndicatorDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Indicador em edição; `null` cria um novo. */
    indicator: VolumeIndicatorDto | null
    categorias: string[]
    saving: boolean
    onSubmit: (input: VolumeIndicatorInput) => Promise<boolean>
}

const EMPTY: VolumeIndicatorInput = { nome: "", unidade: "", categorias: [], ativo: true }

/** Inclui ou edita um indicador de volume: nome no dashboard, unidade e as categorias de produto que entram. */
export function VolumeIndicatorDialog({ open, onOpenChange, indicator, categorias, saving, onSubmit }: VolumeIndicatorDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                {/* Monta a cada abertura: o formulário começa com o indicador escolhido. */}
                {open && <IndicatorForm indicator={indicator} categorias={categorias} saving={saving} onSubmit={onSubmit} onClose={() => onOpenChange(false)} />}
            </DialogContent>
        </Dialog>
    )
}

function IndicatorForm({ indicator, categorias, saving, onSubmit, onClose }: Omit<VolumeIndicatorDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
    const form = useForm<VolumeIndicatorInput>({
        resolver: zodResolver(volumeIndicatorSchema),
        defaultValues: indicator ? { id: indicator.id, nome: indicator.nome, unidade: indicator.unidade, categorias: indicator.categorias, ativo: indicator.ativo } : EMPTY,
        mode: "onChange",
    })
    const errors = form.formState.errors
    const submit = form.handleSubmit(async (input) => {
        if (await onSubmit(input)) onClose()
    })

    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <DialogHeader>
                <DialogTitle>{indicator ? "Editar indicador de volume" : "Novo indicador de volume"}</DialogTitle>
                <DialogDescription>Soma as quantidades vendidas dos produtos destas categorias nas cotações aceitas da campanha.</DialogDescription>
            </DialogHeader>
            <div className={FORM_GRID}>
                <Field labelClassName="text-xs font-semibold" id="indicador-nome" label="Nome no dashboard" error={errors.nome?.message}>
                    <Input id="indicador-nome" autoComplete="off" placeholder="Ex.: Itens vendidos" {...form.register("nome")} />
                </Field>
                <Field labelClassName="text-xs font-semibold" id="indicador-unidade" label="Unidade" error={errors.unidade?.message}>
                    <Input id="indicador-unidade" autoComplete="off" placeholder="Ex.: unidades" {...form.register("unidade")} />
                </Field>
            </div>
            <Field labelClassName="text-xs font-semibold" id="indicador-categorias" label="Categorias de produto que entram" error={errors.categorias?.message}>
                <Controller
                    control={form.control}
                    name="categorias"
                    render={({ field }) => (
                        <MultiAutocomplete
                            id="indicador-categorias"
                            options={categorias.map((categoria) => ({ value: categoria, label: categoria }))}
                            value={field.value}
                            onChange={field.onChange}
                            placeholder={categorias.length ? "Digite para buscar a categoria…" : "Nenhuma categoria nos produtos da empresa"}
                            emptyText="Nenhuma categoria encontrada"
                            hideSelected
                            aria-label="Categorias de produto que entram"
                        />
                    )}
                />
            </Field>
            <FormToggleCard
                control={form.control}
                name="ativo"
                id="indicador-ativo"
                label="Indicador ativo"
                description="Inativo some do relatório, da tela de clientes e do ranking, sem perder a configuração."
            />
            <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="submit" disabled={saving}>
                    {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    {indicator ? "Salvar" : "Incluir indicador"}
                </Button>
            </DialogFooter>
        </form>
    )
}
