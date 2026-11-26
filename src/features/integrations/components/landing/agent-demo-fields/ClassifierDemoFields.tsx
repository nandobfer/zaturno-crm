"use client"

import { FORM_GRID } from "@/components/crm/form-grid"
import { LANDING_LIMITS } from "@/features/landing/constants"
import { LandingItemsShell } from "../LandingItemsShell"
import { LandingTextField } from "../LandingTextField"
import { landingPath, newLandingItemId, type LandingFormApi } from "../landing-form"
import { useLandingList } from "../useLandingList"
import { DemoItemRow, DemoScoreField, DemoSwitchField } from "./demo-field-parts"

const LIST = "conteudo.agentes.classificador.demonstracao.roteiro.clientes"

/** Roteiro do Agente Classificador (ZC-58): clientes (2 a 8) com classe, nota de 0 a 100, sinal e se é indicado. */
export function ClassifierDemoFields({ form, disabled }: { form: LandingFormApi; disabled?: boolean }) {
    const list = useLandingList(form, LIST)
    const { min, max } = LANDING_LIMITS.demoClients
    return (
        <fieldset className="flex flex-col gap-150">
            <legend className="pb-100 text-body font-medium text-default">Clientes</legend>
            <p className="text-body-small text-subtle">No fim da demonstração, a lista é reordenada pela nota e os indicados ganham destaque.</p>
            <LandingItemsShell
                items={list.fields}
                getId={(field) => field.key}
                label="Clientes da demonstração"
                itemName={(_field, index) => `o cliente ${index + 1}`}
                min={min}
                max={max}
                addLabel="Adicionar cliente"
                emptyTitle="Nenhum cliente"
                disabled={disabled}
                error={list.error}
                onAdd={() => list.append({ id: newLandingItemId("cliente"), nome: "", classe: "", nota: 50, sinal: "", indicado: false })}
                onReorder={list.reorder}
                renderItem={(_field, index, drag) => (
                    <DemoItemRow drag={drag} removeLabel={`Remover o cliente ${index + 1}`} minLabel={`Mantenha ao menos ${min} clientes`} canRemove={list.fields.length > min} disabled={disabled} onRemove={() => list.remove(index)}>
                        <LandingTextField form={form} name={landingPath(LIST, index, "nome")} label={`Nome do cliente ${index + 1}`} maxLength={LANDING_LIMITS.title} disabled={disabled} />
                        <div className={FORM_GRID}>
                            <LandingTextField form={form} name={landingPath(LIST, index, "classe")} label={`Classe do cliente ${index + 1}`} maxLength={LANDING_LIMITS.label} disabled={disabled} />
                            <DemoScoreField form={form} name={landingPath(LIST, index, "nota")} label={`Nota do cliente ${index + 1} (0 a 100)`} disabled={disabled} />
                        </div>
                        <LandingTextField form={form} name={landingPath(LIST, index, "sinal")} label={`Sinal do cliente ${index + 1}`} maxLength={LANDING_LIMITS.label} disabled={disabled} />
                        <DemoSwitchField form={form} name={landingPath(LIST, index, "indicado")} label={`Cliente ${index + 1} indicado na campanha`} disabled={disabled} />
                    </DemoItemRow>
                )}
            />
        </fieldset>
    )
}
