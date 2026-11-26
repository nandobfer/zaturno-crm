"use client"

import { IconButton } from "@/components/zaturno/button"
import { LANDING_LIMITS } from "@/features/landing/constants"
import { LandingItemsShell } from "./LandingItemsShell"
import { LandingTextField } from "./LandingTextField"
import { newLandingItemId, type LandingFormApi } from "./landing-form"
import { useLandingList } from "./useLandingList"

/** Destaques do início (as frases com ✓): de 0 a 5. */
export function LandingHighlightsField({ form, disabled }: { form: LandingFormApi; disabled?: boolean }) {
    const list = useLandingList(form, "conteudo.inicio.destaques")
    const { min, max } = LANDING_LIMITS.highlights
    return (
        <fieldset className="flex min-w-0 flex-col gap-150">
            <legend className="pb-100 text-body font-medium text-default">Destaques</legend>
            <LandingItemsShell
                items={list.fields}
                getId={(field) => field.key}
                label="Destaques do início"
                itemName={(_field, index) => `o destaque ${index + 1}`}
                min={min}
                max={max}
                addLabel="Adicionar destaque"
                emptyTitle="Nenhum destaque"
                disabled={disabled}
                error={list.error}
                onAdd={() => list.append({ id: newLandingItemId("destaque"), texto: "" })}
                onReorder={list.reorder}
                renderItem={(_field, index, drag) => (
                    <div className="flex items-start gap-150 rounded-100 border border-default bg-surface p-150">
                        <span className="pt-300">{drag.handle}</span>
                        <div className="min-w-0 flex-1">
                            <LandingTextField form={form} name={`conteudo.inicio.destaques.${index}.texto`} label={`Destaque ${index + 1}`} maxLength={LANDING_LIMITS.title} disabled={disabled} />
                        </div>
                        <span className="pt-300">
                            <IconButton icon="trash-2" label={`Remover o destaque ${index + 1}`} appearance="subtle" size="sm" disabled={disabled} onClick={() => list.remove(index)} />
                        </span>
                    </div>
                )}
            />
        </fieldset>
    )
}
