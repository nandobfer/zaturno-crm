"use client"

import { AnimatePresence, motion } from "framer-motion"
import { FieldError, Label } from "@/components/zaturno/field"
import { Select } from "@/components/zaturno/select"
import { OptionTabs } from "@/components/crm/option-tabs"
import { transcriptionModesOf, type AiProviderId, type AiProviderStatusDto, type AiTranscriptionMode } from "@/lib/ai/providers"
import { REMOVED_AI_PROVIDER_LABEL, TRANSCRIPTION_MODE_HINTS } from "../constants"
import { useAiModels } from "../hooks/useAi"
import { ModelPicker } from "./ModelPicker"

const DEFAULT_OPTION = "__default__"

/** Provedor, modelo e variante (e, na transcrição, o modo do modelo escolhido). */
export interface ProviderModelChoiceValue {
    provider: AiProviderId | null
    model: string | null
    variant: string | null
    modo?: AiTranscriptionMode
}

/** O que o seletor aceita: o mesmo filtro vale para o principal e para o fallback. */
export interface ProviderFilter {
    /** O uso precisa de provedor que execute as ferramentas do CRM (Agente Vendedor). */
    requireTools?: boolean
    /** O uso precisa de provedor que leia PDF e imagem (Leitura de documentos). */
    requireFiles?: boolean
    /** Uso de transcrição: só provedores que transcrevem; o modelo escolhido define o `modo`. */
    transcription?: boolean
    /** O uso aceita o JEV (decisão estruturada, sem texto). */
    allowJev?: boolean
    /** Só o JEV (Decisões com o JEV): sem abas de provedor. */
    onlyJev?: boolean
}

function providerReason(provider: AiProviderStatusDto, filter: ProviderFilter): string | null {
    if (filter.transcription && transcriptionModesOf(provider).length === 0) return "não transcreve áudio"
    if (filter.requireTools && !provider.supportsTools) return "não executa as ferramentas do CRM"
    if (filter.requireFiles && !provider.supportsFiles) return "não lê PDF nem imagem"
    if (!provider.configured) return "não configurado"
    return null
}

/**
 * Provedores que o seletor mostra (os fixos na ordem padrão e os customizados de "Provedores de IA"), com o motivo dos
 * travados. Um provedor salvo que não existe mais (customizado excluído) aparece como "Provedor removido", travado,
 * até alguém trocar (ZC-75).
 */
export function providerOptions(providers: readonly AiProviderStatusDto[], filter: ProviderFilter, readOnly = false, selected: string | null = null) {
    const options = providers
        .filter((provider) => (filter.onlyJev ? provider.id === "jev" : provider.supportsTextGeneration || (filter.allowJev && provider.id === "jev")))
        .map((provider) => {
            const reason = providerReason(provider, filter)
            return { value: provider.id as string, label: provider.name, disabled: Boolean(reason) || readOnly, title: reason ? `${provider.name}: ${reason}` : undefined }
        })
    if (selected && providers.length > 0 && !providers.some((provider) => provider.id === selected)) options.push({ value: selected, label: REMOVED_AI_PROVIDER_LABEL, disabled: true, title: `${REMOVED_AI_PROVIDER_LABEL}: escolha outro provedor` })
    return options
}

interface ProviderModelFieldsProps extends ProviderFilter {
    /** Prefixo dos ids (`ai` no principal, `ai-fallback` no fallback). */
    idPrefix: string
    value: ProviderModelChoiceValue
    onChange: (patch: Partial<ProviderModelChoiceValue>) => void
    providers: readonly AiProviderStatusDto[]
    errors?: { provider?: string; model?: string }
    providerLabel?: string
    modelLabel?: string
    readOnly?: boolean
}

/**
 * Seletor de provedor/modelo de IA — o MESMO em todo o app (usos de IA, fallback e JEV): abas de
 * provedor da lista padrão, busca de modelo e variante quando o modelo oferece.
 */
export function ProviderModelFields({ idPrefix, value, onChange, providers, errors = {}, providerLabel = "Provedor", modelLabel = "Modelo", readOnly = false, ...filter }: ProviderModelFieldsProps) {
    const models = useAiModels(filter.transcription ? null : value.provider)
    const current = providers.find((item) => item.id === value.provider)
    const model = (models.data ?? []).find((item) => item.id === value.model)
    const options = providerOptions(providers, filter, readOnly, value.provider)
    const showVariant = !filter.transcription && Boolean(current?.variantLabel) && Boolean(model && model.variants.length > 0)

    return (
        <div className="space-y-4">
            {!filter.onlyJev && (
                <div className="flex flex-col gap-050">
                    <Label>{providerLabel}</Label>
                    <OptionTabs<string>
                        value={value.provider ?? ""}
                        onChange={(next) => {
                            if (next !== value.provider) onChange({ provider: next as AiProviderId, model: null, variant: null, ...(filter.transcription ? { modo: "dedicado" as const } : {}) })
                        }}
                        options={options}
                        aria-label={`${providerLabel} de IA`}
                    />
                    <FieldError id={`${idPrefix}-provider-error`} error={errors.provider} />
                </div>
            )}
            <div className={showVariant ? "grid gap-4 sm:grid-cols-2" : "grid gap-4"}>
                <div className="flex flex-col gap-050" data-invalid={errors.model ? "true" : undefined}>
                    <Label htmlFor={`${idPrefix}-model`}>{modelLabel}</Label>
                    {filter.transcription ? (
                        <ModelPicker id={`${idPrefix}-model`} kind="transcription" provider={value.provider} value={value.model} onPick={(item) => onChange({ model: item.id, variant: null, modo: item.modo })} disabled={readOnly} />
                    ) : (
                        <ModelPicker id={`${idPrefix}-model`} provider={filter.onlyJev ? (current?.configured ? "jev" : null) : value.provider} value={value.model} onPick={(item) => onChange({ model: item.id, variant: null })} disabled={readOnly} />
                    )}
                    <FieldError id={`${idPrefix}-model-error`} error={errors.model} />
                    <AnimatePresence mode="wait" initial={false}>
                        {filter.transcription && value.model && value.modo && (
                            <motion.p key={value.modo} initial={{ opacity: 0, y: -2 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -2 }} transition={{ duration: 0.15 }} className="text-xs text-muted-foreground">
                                {TRANSCRIPTION_MODE_HINTS[value.modo]}
                            </motion.p>
                        )}
                    </AnimatePresence>
                </div>
                <AnimatePresence initial={false}>
                    {showVariant && current && model && (
                        <motion.div key="variant" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                            <Select
                                id={`${idPrefix}-variant`}
                                label={current.variantLabel}
                                value={value.variant ?? DEFAULT_OPTION}
                                onValueChange={(next) => onChange({ variant: next === DEFAULT_OPTION ? null : next })}
                                options={[{ value: DEFAULT_OPTION, label: "Padrão do modelo" }, ...model.variants.map((variant) => ({ value: variant, label: variant }))]}
                                disabled={readOnly}
                            />
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    )
}
