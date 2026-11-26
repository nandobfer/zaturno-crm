"use client"

import { Controller } from "react-hook-form"
import { OptionTabs } from "@/components/crm/option-tabs"
import { LANDING_LIMITS } from "@/features/landing/constants"
import { LandingItemsShell } from "../LandingItemsShell"
import { LandingTextField } from "../LandingTextField"
import { landingPath, newLandingItemId, type LandingFormApi } from "../landing-form"
import { useLandingList } from "../useLandingList"
import { DemoItemRow } from "./demo-field-parts"

const BASE = "conteudo.agentes.atendente.demonstracao.roteiro"
const LIST = `${BASE}.mensagens` as const
const AUTHORS = [
    { value: "cliente", label: "Cliente" },
    { value: "agente", label: "Agente" },
    { value: "aviso", label: "Aviso de passagem" },
]

/** Roteiro da conversa do Agente Atendente (ZC-58): o nome do contato e as mensagens (2 a 12), com quem envia. */
export function AttendantDemoFields({ form, disabled }: { form: LandingFormApi; disabled?: boolean }) {
    const list = useLandingList(form, LIST)
    const { min, max } = LANDING_LIMITS.demoMessages
    return (
        <div className="flex flex-col gap-300">
            <LandingTextField form={form} name={`${BASE}.contato`} label="Nome do contato na conversa" maxLength={LANDING_LIMITS.label} disabled={disabled} />
            <fieldset className="flex flex-col gap-150">
                <legend className="pb-100 text-body font-medium text-default">Mensagens</legend>
                <LandingItemsShell
                    items={list.fields}
                    getId={(field) => field.key}
                    label="Mensagens da conversa"
                    itemName={(_field, index) => `a mensagem ${index + 1}`}
                    min={min}
                    max={max}
                    addLabel="Adicionar mensagem"
                    emptyTitle="Nenhuma mensagem"
                    disabled={disabled}
                    error={list.error}
                    onAdd={() => list.append({ id: newLandingItemId("mensagem"), autor: "cliente", texto: "" })}
                    onReorder={list.reorder}
                    renderItem={(_field, index, drag) => (
                        <DemoItemRow drag={drag} removeLabel={`Remover a mensagem ${index + 1}`} minLabel={`Mantenha ao menos ${min} mensagens`} canRemove={list.fields.length > min} disabled={disabled} onRemove={() => list.remove(index)}>
                            <Controller
                                control={form.control}
                                name={`${LIST}.${index}.autor`}
                                render={({ field }) => (
                                    <OptionTabs aria-label={`Quem envia a mensagem ${index + 1}`} size="sm" options={AUTHORS} value={field.value} onChange={field.onChange} disabled={disabled} className="w-full" />
                                )}
                            />
                            <LandingTextField form={form} name={landingPath(LIST, index, "texto")} label={`Texto da mensagem ${index + 1}`} maxLength={LANDING_LIMITS.text} disabled={disabled} multiline />
                        </DemoItemRow>
                    )}
                />
            </fieldset>
        </div>
    )
}
