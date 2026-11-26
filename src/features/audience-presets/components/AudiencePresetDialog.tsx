"use client"

import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { Modal, footerClasses } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { FormToggleCard } from "@/components/crm/toggle-card"
import { Field } from "@/components/crm/field"
import { cn } from "@/lib/zaturno/utils"
import { SegmentFilters } from "@/features/campaigns/components/wizard/SegmentFilters"
import { DEFAULT_CAMPAIGN_FILTERS, useCampaigns } from "@/features/campaigns/hooks/useCampaigns"
import { useClassificadorStatus } from "@/features/classificador/hooks/useClassificador"
import type { SegmentInput } from "@/features/campaigns/schemas"
import { AUDIENCE_PRESET_DESCRIPTION_MAX, AUDIENCE_PRESET_ICONS } from "../constants"
import { audiencePresetInputSchema, type AudiencePresetData, type AudiencePresetInput } from "../schemas"
import type { AudiencePresetDto } from "../types"
import { AUDIENCE_PRESET_ICON } from "./preset-icons"

interface AudiencePresetDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Público em edição; `null` cria um novo. */
    preset: AudiencePresetDto | null
    saving: boolean
    onSubmit: (data: AudiencePresetData) => Promise<boolean>
}

/** Inclui ou edita um público pronto: nome, descrição, ícone e os filtros do segmento (sem filiais nem lista). */
export function AudiencePresetDialog({ open, onOpenChange, preset, saving, onSubmit }: AudiencePresetDialogProps) {
    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            size="lg"
            icon={preset ? "pencil" : "plus"}
            title={preset ? "Editar público pronto" : "Novo público pronto"}
            description="Os mesmos filtros da etapa Segmento, sem filiais e sem clientes específicos. Períodos por atalho são calculados no dia em que o público é aplicado."
            className="max-h-[90vh]"
        >
            {open && <AudiencePresetForm preset={preset} saving={saving} onSubmit={onSubmit} onClose={() => onOpenChange(false)} />}
        </Modal>
    )
}

function AudiencePresetForm({ preset, saving, onSubmit, onClose }: Omit<AudiencePresetDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
    const form = useForm<AudiencePresetInput, unknown, AudiencePresetData>({
        resolver: zodResolver(audiencePresetInputSchema),
        defaultValues: preset ? { nome: preset.nome, descricao: preset.descricao, icone: preset.icone, filtros: preset.filtros, ativo: preset.ativo } : { nome: "", descricao: "", icone: "users", filtros: {}, ativo: true },
        mode: "onChange",
    })
    const campaigns = useCampaigns(DEFAULT_CAMPAIGN_FILTERS)
    const classificador = useClassificadorStatus().data ?? null
    const errors = form.formState.errors
    const submit = form.handleSubmit(async (data) => {
        if (await onSubmit(data)) onClose()
    })

    return (
        <form onSubmit={submit} className="space-y-4 pt-100" noValidate>
            <TextField id="publico-nome" label="Nome" isRequired autoComplete="off" placeholder="Ex.: Reativar inativos" error={errors.nome?.message} {...form.register("nome")} />
            <TextField id="publico-descricao" label="Descrição" autoComplete="off" maxLength={AUDIENCE_PRESET_DESCRIPTION_MAX} placeholder="Uma frase sobre quem entra" error={errors.descricao?.message} {...form.register("descricao")} />
            <Field id="publico-icone" label="Ícone" error={errors.icone?.message}>
                <Controller
                    control={form.control}
                    name="icone"
                    render={({ field }) => (
                        <div id="publico-icone" role="radiogroup" aria-label="Ícone" className="flex flex-wrap gap-2">
                            {AUDIENCE_PRESET_ICONS.map((icone) => {
                                const Icon = AUDIENCE_PRESET_ICON[icone]
                                const active = field.value === icone
                                return (
                                    <button
                                        key={icone}
                                        type="button"
                                        role="radio"
                                        aria-checked={active}
                                        aria-label={icone}
                                        onClick={() => field.onChange(icone)}
                                        className={cn("flex h-9 w-9 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focused", active ? "border-brand bg-brand-bold text-inverse" : "border-input hover:bg-neutral-subtle-hovered")}
                                    >
                                        <Icon className="h-4 w-4" aria-hidden />
                                    </button>
                                )
                            })}
                        </div>
                    )}
                />
            </Field>
            <Field id="publico-filtros" label="Filtros" error={(errors.filtros as { message?: string } | undefined)?.message ?? (errors.filtros?.root as { message?: string } | undefined)?.message}>
                <Controller
                    control={form.control}
                    name="filtros"
                    render={({ field }) => (
                        <SegmentFilters
                            value={(field.value ?? {}) as SegmentInput["filtros"]}
                            onChange={field.onChange}
                            previousCampaigns={(campaigns.data ?? []).filter((item) => item.status !== "rascunho")}
                            classificador={classificador}
                            preset
                        />
                    )}
                />
            </Field>
            <FormToggleCard control={form.control} name="ativo" id="publico-ativo" label="Público pronto ativo" description="Inativo não aparece na etapa Segmento; as campanhas que já usaram os filtros continuam iguais." />
            {/* O rodapé fica dentro do <form> para o botão principal ser o submit dele. */}
            <div className={cn(footerClasses, "sticky bottom-0 -mx-300 border-t border-default bg-surface")}>
                <Button onClick={onClose}>Cancelar</Button>
                <Button type="submit" appearance="primary" isLoading={saving}>
                    {preset ? "Salvar" : "Incluir público pronto"}
                </Button>
            </div>
        </form>
    )
}
