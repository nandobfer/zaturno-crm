"use client"

import { Controller } from "react-hook-form"
import { IconButton } from "@/components/zaturno/button"
import { OptionTabs } from "@/components/crm/option-tabs"
import { LANDING_FEATURE_ICON_LABELS, LANDING_FEATURE_ICONS, LANDING_LIMITS } from "@/features/landing/constants"
import { LandingItemsShell } from "./LandingItemsShell"
import { LandingTextField } from "./LandingTextField"
import { newLandingItemId, type LandingFormApi } from "./landing-form"
import { useLandingList } from "./useLandingList"

const ICON_OPTIONS = LANDING_FEATURE_ICONS.map((value) => ({ value, label: LANDING_FEATURE_ICON_LABELS[value] }))

/** Cartões de Recursos: ícone (lista fixa), título e texto; de 1 a 9. */
export function LandingFeaturesField({ form, disabled }: { form: LandingFormApi; disabled?: boolean }) {
    const list = useLandingList(form, "conteudo.recursos.itens")
    const { min, max } = LANDING_LIMITS.features
    return (
        <fieldset className="flex min-w-0 flex-col gap-150">
            <legend className="pb-100 text-body font-medium text-default">Cartões</legend>
            <LandingItemsShell
                items={list.fields}
                getId={(field) => field.key}
                label="Cartões de recursos"
                itemName={(_field, index) => `o recurso ${index + 1}`}
                min={min}
                max={max}
                addLabel="Adicionar recurso"
                emptyTitle="Nenhum recurso"
                disabled={disabled}
                error={list.error}
                onAdd={() => list.append({ id: newLandingItemId("recurso"), icone: "message", titulo: "", texto: "" })}
                onReorder={list.reorder}
                renderItem={(_field, index, drag) => (
                    <div className="flex items-start gap-150 rounded-100 border border-default bg-surface p-150">
                        <span className="pt-100">{drag.handle}</span>
                        <div className="flex min-w-0 flex-1 flex-col gap-200">
                            <Controller
                                control={form.control}
                                name={`conteudo.recursos.itens.${index}.icone`}
                                render={({ field }) => (
                                    <OptionTabs aria-label={`Ícone do recurso ${index + 1}`} size="sm" options={ICON_OPTIONS} value={field.value} onChange={field.onChange} disabled={disabled} className="w-full" />
                                )}
                            />
                            <LandingTextField form={form} name={`conteudo.recursos.itens.${index}.titulo`} label={`Título do recurso ${index + 1}`} maxLength={LANDING_LIMITS.title} disabled={disabled} />
                            <LandingTextField form={form} name={`conteudo.recursos.itens.${index}.texto`} label={`Texto do recurso ${index + 1}`} maxLength={LANDING_LIMITS.text} disabled={disabled} multiline />
                        </div>
                        <IconButton
                            icon="trash-2"
                            label={list.fields.length > min ? `Remover o recurso ${index + 1}` : "Mantenha ao menos um recurso"}
                            appearance="subtle"
                            size="sm"
                            disabled={disabled || list.fields.length <= min}
                            onClick={() => list.remove(index)}
                        />
                    </div>
                )}
            />
        </fieldset>
    )
}
