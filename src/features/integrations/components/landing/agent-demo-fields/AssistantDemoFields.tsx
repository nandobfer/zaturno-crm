"use client"

import type { FieldArrayPath } from "react-hook-form"
import { LANDING_LIMITS } from "@/features/landing/constants"
import { LandingItemsShell } from "../LandingItemsShell"
import { LandingTextField } from "../LandingTextField"
import { landingPath, newLandingItemId, type LandingForm, type LandingFormApi } from "../landing-form"
import { useLandingList } from "../useLandingList"
import { DemoItemRow } from "./demo-field-parts"

const LIST = "conteudo.agentes.assistente.demonstracao.roteiro.cenas"

/** Ações de uma cena (1 a 5), na ordem em que aparecem marcadas. */
function SceneActions({ form, scene, disabled }: { form: LandingFormApi; scene: number; disabled?: boolean }) {
    const name = `${LIST}.${scene}.acoes` as FieldArrayPath<LandingForm>
    const list = useLandingList(form, name)
    const { min, max } = LANDING_LIMITS.demoActions
    return (
        <fieldset className="flex flex-col gap-150">
            <legend className="pb-100 text-body font-medium text-default">Ações da cena {scene + 1}</legend>
            <LandingItemsShell
                items={list.fields}
                getId={(field) => field.key}
                label={`Ações da cena ${scene + 1}`}
                itemName={(_field, index) => `a ação ${index + 1}`}
                min={min}
                max={max}
                addLabel="Adicionar ação"
                emptyTitle="Nenhuma ação"
                disabled={disabled}
                error={list.error}
                onAdd={() => list.append({ id: newLandingItemId("acao"), texto: "" } as never)}
                onReorder={list.reorder}
                renderItem={(_field, index, drag) => (
                    <DemoItemRow drag={drag} removeLabel={`Remover a ação ${index + 1}`} minLabel="Mantenha ao menos uma ação" canRemove={list.fields.length > min} disabled={disabled} onRemove={() => list.remove(index)}>
                        <LandingTextField form={form} name={landingPath(name, index, "texto")} label={`Ação ${index + 1} da cena ${scene + 1}`} maxLength={LANDING_LIMITS.title} disabled={disabled} />
                    </DemoItemRow>
                )}
            />
        </fieldset>
    )
}

/** Roteiro do Agente Assistente (ZC-58): cenas (1 a 3), cada uma com o pedido, as ações e a resposta. */
export function AssistantDemoFields({ form, disabled }: { form: LandingFormApi; disabled?: boolean }) {
    const list = useLandingList(form, LIST)
    const { min, max } = LANDING_LIMITS.demoScenes
    return (
        <fieldset className="flex flex-col gap-150">
            <legend className="pb-100 text-body font-medium text-default">Cenas</legend>
            <LandingItemsShell
                items={list.fields}
                getId={(field) => field.key}
                label="Cenas da demonstração"
                itemName={(_field, index) => `a cena ${index + 1}`}
                min={min}
                max={max}
                addLabel="Adicionar cena"
                emptyTitle="Nenhuma cena"
                disabled={disabled}
                error={list.error}
                onAdd={() => list.append({ id: newLandingItemId("cena"), pedido: "", acoes: [{ id: newLandingItemId("acao"), texto: "" }], resposta: "" })}
                onReorder={list.reorder}
                renderItem={(_field, index, drag) => (
                    <DemoItemRow drag={drag} removeLabel={`Remover a cena ${index + 1}`} minLabel="Mantenha ao menos uma cena" canRemove={list.fields.length > min} disabled={disabled} onRemove={() => list.remove(index)}>
                        <LandingTextField form={form} name={landingPath(LIST, index, "pedido")} label={`Pedido da cena ${index + 1}`} maxLength={LANDING_LIMITS.text} disabled={disabled} multiline />
                        <SceneActions form={form} scene={index} disabled={disabled} />
                        <LandingTextField form={form} name={landingPath(LIST, index, "resposta")} label={`Resposta da cena ${index + 1}`} maxLength={LANDING_LIMITS.text} disabled={disabled} multiline />
                    </DemoItemRow>
                )}
            />
        </fieldset>
    )
}
