"use client"

import type { AiProviderStatusDto } from "@/lib/ai/providers"
import { FallbackList, fallbackLabel } from "./FallbackList"
import { ProviderModelFields, type ProviderFilter, type ProviderModelChoiceValue } from "./ProviderModelFields"

export { fallbackLabel }

export const FALLBACK_HINT =
    "Usados só quando a tentativa anterior falha no provedor: credencial recusada, provedor não configurado, limite de uso, indisponibilidade ou tempo esgotado. A lista é tentada em ordem e cada item tem o próprio tempo-limite."

/** Fallback recém-adicionado: vazio (exige provedor e modelo); na transcrição, já no modo do modelo dedicado. */
export function emptyFallback(filter: ProviderFilter): ProviderModelChoiceValue {
    return { provider: filter.onlyJev ? "jev" : null, model: null, variant: null, ...(filter.transcription ? { modo: "dedicado" as const } : {}) }
}

export type FallbackItemErrors = { provider?: string; model?: string } | undefined

interface FallbackListSectionProps extends ProviderFilter {
    /** Prefixo dos ids (o do principal + `-fallback`); cada item ganha `-{n}`. */
    idPrefix: string
    value: readonly ProviderModelChoiceValue[]
    onChange: (next: ProviderModelChoiceValue[]) => void
    providers: readonly AiProviderStatusDto[]
    /** Erros por item, no índice da lista. */
    errors?: readonly FallbackItemErrors[]
    readOnly?: boolean
}

/**
 * "Provedores de reserva (fallback)" de um seletor de IA: lista ORDENADA e sem limite (`FallbackList`), cada item com o
 * MESMO seletor de provedor/modelo do principal (mesmo filtro) e o botão de remover. Nasce vazia; o botão "Adicionar
 * fallback" inclui um item vazio no fim. Itens entram e saem com animação.
 */
export function FallbackListSection({ idPrefix, value, onChange, providers, errors = [], readOnly = false, ...filter }: FallbackListSectionProps) {
    return (
        <FallbackList
            idPrefix={idPrefix}
            value={value}
            onChange={onChange}
            emptyItem={() => emptyFallback(filter)}
            title={filter.onlyJev ? "Modelos de reserva (fallback)" : "Provedores de reserva (fallback)"}
            hint={FALLBACK_HINT}
            listLabel={filter.onlyJev ? "Modelos de reserva" : "Provedores de reserva"}
            emptyText="Sem fallback: se o principal falhar, o uso falha."
            readOnly={readOnly}
            renderItem={(item, index, label, replace) => (
                <ProviderModelFields
                    idPrefix={`${idPrefix}-${index + 1}`}
                    value={item}
                    onChange={(patch) => replace({ ...item, ...patch })}
                    providers={providers}
                    errors={errors[index]}
                    providerLabel={`Provedor do ${label}`}
                    modelLabel={`Modelo do ${label}`}
                    readOnly={readOnly}
                    {...filter}
                />
            )}
        />
    )
}
