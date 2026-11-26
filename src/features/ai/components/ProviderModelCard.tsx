"use client"

import { Card } from "@/components/zaturno/card"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID_WIDE } from "@/components/crm/form-grid"
import type { AiProviderId, AiProviderStatusDto, AiTranscriptionMode } from "@/lib/ai/providers"
import { FallbackListSection, type FallbackItemErrors } from "./FallbackListSection"
import { ProviderModelFields, type ProviderModelChoiceValue } from "./ProviderModelFields"

export interface ModelValue {
    provider: AiProviderId | null
    model: string | null
    variant: string | null
    temperature: number | null
    maxOutputTokens: number | null
    /** Só na transcrição: modo do modelo escolhido (grupo do seletor). */
    modo?: AiTranscriptionMode
    /** Provedores/modelos de reserva, na ordem das tentativas; ausente = o uso não oferece fallback. */
    fallbacks?: ProviderModelChoiceValue[]
}

export interface ModelErrors {
    provider?: string
    model?: string
    temperature?: string
    maxOutputTokens?: string
    /** Erros de cada fallback, no índice da lista. */
    fallbacks?: FallbackItemErrors[]
}

interface ProviderModelCardProps {
    value: ModelValue
    onChange: (patch: Partial<ModelValue>) => void
    providers: readonly AiProviderStatusDto[]
    errors?: ModelErrors
    /** O uso precisa de provedor que execute as ferramentas do CRM (Agente Vendedor). */
    requireTools?: boolean
    /** O uso precisa de provedor que leia PDF e imagem (Leitura de documentos). */
    requireFiles?: boolean
    /**
     * Uso de transcrição: só provedores que transcrevem (modelo dedicado ou que ouve áudio), seletor
     * em dois grupos (o modelo escolhido define o `modo`), sem variante nem amostragem.
     */
    transcription?: boolean
    /** O uso aceita o JEV (decisão estruturada, sem texto): ex.: sugestão de produtos afins do Classificador. */
    allowJev?: boolean
    readOnly?: boolean
}

/**
 * Provedor, modelo, variante, amostragem e a lista de provedores de reserva (fallbacks) de um uso de IA. O seletor
 * de provedor/modelo é o compartilhado (`ProviderModelFields`), com a lista padrão de provedores.
 */
export function ProviderModelCard({ value, onChange, providers, errors = {}, requireTools = false, requireFiles = false, transcription = false, allowJev = false, readOnly = false }: ProviderModelCardProps) {
    const current = providers.find((item) => item.id === value.provider)
    const filter = { requireTools, requireFiles, transcription, allowJev }

    return (
        <Card title="Provedor e modelo" description="Provedores configurados em Integrações › Inteligência artificial › Provedores.">
            <div className="space-y-4">
                <ProviderModelFields idPrefix="ai" value={value} onChange={onChange} providers={providers} errors={{ provider: errors.provider, model: errors.model }} readOnly={readOnly} {...filter} />
                {!transcription && current?.supportsSampling !== false && (
                    <div className={FORM_GRID_WIDE}>
                        <TextField
                            id="ai-temperature"
                            label="Temperatura"
                            error={errors.temperature}
                            type="number"
                            step="0.1"
                            min={0}
                            max={2}
                            placeholder="Padrão do modelo"
                            value={value.temperature ?? ""}
                            disabled={readOnly}
                            onChange={(event) => onChange({ temperature: event.target.value === "" ? null : Number(event.target.value) })}
                        />
                        <TextField
                            id="ai-max-tokens"
                            label="Máximo de tokens na resposta"
                            error={errors.maxOutputTokens}
                            type="number"
                            min={256}
                            placeholder="Padrão do modelo"
                            value={value.maxOutputTokens ?? ""}
                            disabled={readOnly}
                            onChange={(event) => onChange({ maxOutputTokens: event.target.value === "" ? null : Number(event.target.value) })}
                        />
                    </div>
                )}
                {value.fallbacks !== undefined && (
                    <FallbackListSection
                        idPrefix="ai-fallback"
                        value={value.fallbacks}
                        onChange={(fallbacks) => onChange({ fallbacks })}
                        providers={providers}
                        errors={errors.fallbacks}
                        readOnly={readOnly}
                        {...filter}
                    />
                )}
            </div>
        </Card>
    )
}
