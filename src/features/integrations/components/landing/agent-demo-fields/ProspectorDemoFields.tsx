"use client"

import { FORM_GRID } from "@/components/crm/form-grid"
import { LANDING_LIMITS } from "@/features/landing/constants"
import { LandingItemsShell } from "../LandingItemsShell"
import { LandingTextField } from "../LandingTextField"
import { landingPath, newLandingItemId, type LandingFormApi } from "../landing-form"
import { useLandingList } from "../useLandingList"
import { DemoItemRow, DemoScoreField, DemoSwitchField } from "./demo-field-parts"

const BASE = "conteudo.agentes.garimpeiro.demonstracao.roteiro"
const LIST = `${BASE}.candidatas` as const

/** Roteiro do Agente Garimpeiro (ZC-58): a busca, as candidatas (2 a 6, ao menos uma aprovada) e o resultado. */
export function ProspectorDemoFields({ form, disabled }: { form: LandingFormApi; disabled?: boolean }) {
    const list = useLandingList(form, LIST)
    const { min, max } = LANDING_LIMITS.demoCandidates
    return (
        <div className="flex flex-col gap-300">
            <LandingTextField form={form} name={`${BASE}.busca`} label="Busca na web" maxLength={LANDING_LIMITS.title} disabled={disabled} />
            <fieldset className="flex flex-col gap-150">
                <legend className="pb-100 text-body font-medium text-default">Candidatas</legend>
                <LandingItemsShell
                    items={list.fields}
                    getId={(field) => field.key}
                    label="Candidatas da demonstração"
                    itemName={(_field, index) => `a candidata ${index + 1}`}
                    min={min}
                    max={max}
                    addLabel="Adicionar candidata"
                    emptyTitle="Nenhuma candidata"
                    disabled={disabled}
                    error={list.error}
                    onAdd={() => list.append({ id: newLandingItemId("candidata"), nome: "", local: "", nota: 50, aprovada: false })}
                    onReorder={list.reorder}
                    renderItem={(_field, index, drag) => (
                        <DemoItemRow drag={drag} removeLabel={`Remover a candidata ${index + 1}`} minLabel={`Mantenha ao menos ${min} candidatas`} canRemove={list.fields.length > min} disabled={disabled} onRemove={() => list.remove(index)}>
                            <LandingTextField form={form} name={landingPath(LIST, index, "nome")} label={`Nome da candidata ${index + 1}`} maxLength={LANDING_LIMITS.title} disabled={disabled} />
                            <div className={FORM_GRID}>
                                <LandingTextField form={form} name={landingPath(LIST, index, "local")} label={`Cidade da candidata ${index + 1}`} maxLength={LANDING_LIMITS.label} disabled={disabled} />
                                <DemoScoreField form={form} name={landingPath(LIST, index, "nota")} label={`Nota da candidata ${index + 1} (0 a 100)`} disabled={disabled} />
                            </div>
                            <DemoSwitchField form={form} name={landingPath(LIST, index, "aprovada")} label={`Candidata ${index + 1} aprovada (vira cliente e lead)`} disabled={disabled} />
                        </DemoItemRow>
                    )}
                />
            </fieldset>
            <LandingTextField form={form} name={`${BASE}.resultado.titulo`} label="Título do resultado" maxLength={LANDING_LIMITS.title} disabled={disabled} />
            <LandingTextField form={form} name={`${BASE}.resultado.texto`} label="Texto do resultado" maxLength={LANDING_LIMITS.text} disabled={disabled} multiline />
        </div>
    )
}
