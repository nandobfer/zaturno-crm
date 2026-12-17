"use client"

import { Controller, useWatch, type UseFormReturn } from "react-hook-form"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Field } from "@/components/crm/field"
import { Card } from "@/components/zaturno/card"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import type { AiProviderStatusDto } from "@/lib/ai/providers"
import type { AssistantFeatureSettings } from "@/features/ai/schemas"
import { ProviderModelCard, type ModelErrors, type ModelValue } from "@/features/ai/components/ProviderModelCard"
import { ProviderModelFields, type ProviderModelChoiceValue } from "@/features/ai/components/ProviderModelFields"
import { ASSISTANT_FAB_COLOR_LABELS, ASSISTANT_FAB_COLORS, ASSISTANT_NAME_MAX, ASSISTANT_TOOL_LOADING_LABELS, ASSISTANT_TOOL_LOADING_MODES, type AssistantFabColor, type AssistantToolLoadingMode } from "../../constants"
import { AssistantAvatarSection } from "./AssistantAvatarSection"

const FAB_COLOR_OPTIONS = ASSISTANT_FAB_COLORS.map((color) => ({ value: color, label: ASSISTANT_FAB_COLOR_LABELS[color] }))
const TOOL_LOADING_OPTIONS = ASSISTANT_TOOL_LOADING_MODES.map((mode) => ({ value: mode, label: ASSISTANT_TOOL_LOADING_LABELS[mode] }))
const TOOL_LOADING_HINTS: Record<AssistantToolLoadingMode, string> = {
    dynamic: "O assistente começa com as ferramentas gerais e procura as demais conforme o pedido: respostas mais rápidas e baratas.",
    full: "Todas as ferramentas que a pessoa pode usar vão ao modelo em toda etapa, como antes. Use para comparar ou se algo não for encontrado.",
}

interface AssistantGeneralSectionProps {
    form: UseFormReturn<AssistantFeatureSettings>
    providers: readonly AiProviderStatusDto[]
    modelValue: ModelValue
    setModel: (patch: Partial<ModelValue>) => void
    modelErrors: ModelErrors
    errorOf: (key: string) => string | undefined
    readOnly: boolean
}

/** Geral: nome de exibição (padrão "Agente Titania"), cor do botão, provedor/modelo/reserva, modelo do título e instruções. */
export function AssistantGeneralSection({ form, providers, modelValue, setModel, modelErrors, errorOf, readOnly }: AssistantGeneralSectionProps) {
    const title = useWatch({ control: form.control, name: "title" })
    const toolLoading = useWatch({ control: form.control, name: "toolLoading" })
    const titleErrors = (form.formState.errors.title ?? {}) as { provider?: { message?: string }; model?: { message?: string } }
    const setTitle = (patch: Partial<ProviderModelChoiceValue>) => form.setValue("title", { ...title, ...patch } as AssistantFeatureSettings["title"], { shouldDirty: true, shouldValidate: true })

    return (
        <>
            <Card title="Identidade" description="Nome que as pessoas veem no botão e no chat. O identificador do agente na rede de memórias não muda.">
                <div className="space-y-4">
                    <TextField id="assistant-display-name" label="Nome de exibição" maxLength={ASSISTANT_NAME_MAX} error={errorOf("displayName")} helperText={`Até ${ASSISTANT_NAME_MAX} caracteres.`} disabled={readOnly} {...form.register("displayName")} />
                    <Field id="assistant-fab-color" label="Cor do botão" error={errorOf("fabColor")} hint="Fundo do botão flutuante que abre o chat.">
                        <Controller
                            control={form.control}
                            name="fabColor"
                            render={({ field }) => <OptionTabs<AssistantFabColor> id="assistant-fab-color" aria-label="Cor do botão" options={FAB_COLOR_OPTIONS} value={field.value} onChange={field.onChange} disabled={readOnly} className="w-full" />}
                        />
                    </Field>
                </div>
            </Card>

            <AssistantAvatarSection form={form} readOnly={readOnly} />

            <ProviderModelCard value={modelValue} onChange={setModel} providers={providers} errors={modelErrors} requireTools readOnly={readOnly} />

            <Card title="Entrega das ferramentas" description="Como as ferramentas do CRM chegam ao modelo em cada resposta. As permissões, as ferramentas desligadas e as confirmações valem igual nos dois modos.">
                <Field id="assistant-tool-loading" label="Modo" error={errorOf("toolLoading")} hint={TOOL_LOADING_HINTS[toolLoading ?? "dynamic"]}>
                    <Controller
                        control={form.control}
                        name="toolLoading"
                        render={({ field }) => (
                            <OptionTabs<AssistantToolLoadingMode> id="assistant-tool-loading" aria-label="Entrega das ferramentas" options={TOOL_LOADING_OPTIONS} value={field.value} onChange={field.onChange} disabled={readOnly} className="w-full" />
                        )}
                    />
                </Field>
            </Card>

            <Card title="Título e resumo das conversas" description="Modelo que dá título e resumo a cada conversa. Sem provedor, usa o principal.">
                <div className="space-y-4">
                    <ProviderModelFields
                        idPrefix="assistant-title"
                        value={{ provider: title?.provider ?? null, model: title?.model ?? null, variant: title?.variant ?? null }}
                        onChange={setTitle}
                        providers={providers}
                        errors={{ provider: titleErrors.provider?.message, model: titleErrors.model?.message }}
                        readOnly={readOnly}
                    />
                    <TextArea id="assistant-title-instructions" label="Instruções do título" rows={4} error={errorOf("titleInstructions")} disabled={readOnly} {...form.register("titleInstructions")} />
                </div>
            </Card>

            <Card title="Instruções" description="Como o assistente se comporta. O CRM acrescenta a regra de linguagem sem termos técnicos, a pessoa, a empresa aberta e as memórias.">
                <div className={FORM_GRID}>
                    <TextArea id="assistant-instructions" label="Instruções do assistente" rows={10} className="sm:col-span-2" error={errorOf("instructions")} disabled={readOnly} {...form.register("instructions")} />
                </div>
            </Card>
        </>
    )
}
