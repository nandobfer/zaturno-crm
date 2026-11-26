"use client"

import { IconButton } from "@/components/zaturno/button"
import { LANDING_LIMITS } from "@/features/landing/constants"
import { LandingIconSelect } from "./LandingIconSelect"
import { LandingItemsShell } from "./LandingItemsShell"
import { LandingTextField } from "./LandingTextField"
import { landingPath, newLandingItemId, type LandingFormApi, type LandingStepsPath } from "./landing-form"
import { useLandingList } from "./useLandingList"

/**
 * Passos de "Como funciona" (numerados na ordem): de 1 a 6. Nas páginas dos agentes (ZC-58), cada passo tem também um
 * ícone (`withIcon`).
 */
export function LandingStepsField({ form, disabled, name = "conteudo.passos.itens", withIcon = false }: { form: LandingFormApi; disabled?: boolean; name?: LandingStepsPath; withIcon?: boolean }) {
    const list = useLandingList(form, name)
    const { min, max } = LANDING_LIMITS.steps
    return (
        <fieldset className="flex min-w-0 flex-col gap-150">
            <legend className="pb-100 text-body font-medium text-default">Passos</legend>
            <LandingItemsShell
                items={list.fields}
                getId={(field) => field.key}
                label="Passos"
                itemName={(_field, index) => `o passo ${index + 1}`}
                min={min}
                max={max}
                addLabel="Adicionar passo"
                emptyTitle="Nenhum passo"
                disabled={disabled}
                error={list.error}
                // O item da landing não tem ícone; o dos agentes tem (o union dos caminhos não distingue os dois).
                onAdd={() => list.append((withIcon ? { id: newLandingItemId("passo"), icone: "message", titulo: "", texto: "" } : { id: newLandingItemId("passo"), titulo: "", texto: "" }) as never)}
                onReorder={list.reorder}
                renderItem={(_field, index, drag) => (
                    <div className="flex items-start gap-150 rounded-100 border border-default bg-surface p-150">
                        <span className="pt-100">{drag.handle}</span>
                        <div className="flex min-w-0 flex-1 flex-col gap-200">
                            {withIcon && <LandingIconSelect form={form} name={landingPath(name, index, "icone")} label={`Ícone do passo ${index + 1}`} disabled={disabled} />}
                            <LandingTextField form={form} name={landingPath(name, index, "titulo")} label={`Título do passo ${index + 1}`} maxLength={LANDING_LIMITS.title} disabled={disabled} />
                            <LandingTextField form={form} name={landingPath(name, index, "texto")} label={`Texto do passo ${index + 1}`} maxLength={LANDING_LIMITS.text} disabled={disabled} multiline />
                        </div>
                        <IconButton
                            icon="trash-2"
                            label={list.fields.length > min ? `Remover o passo ${index + 1}` : "Mantenha ao menos um passo"}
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
