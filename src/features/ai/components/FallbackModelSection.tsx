"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ToggleCard } from "@/components/crm/toggle-card"
import type { AiProviderStatusDto } from "@/lib/ai/providers"
import { ProviderModelFields, type ProviderFilter, type ProviderModelChoiceValue } from "./ProviderModelFields"

export const FALLBACK_HINT = "Usado só quando o principal falha no provedor: credencial recusada, provedor não configurado, limite de uso, indisponibilidade ou tempo esgotado."

/** Fallback recém-ligado: vazio (exige provedor e modelo); na transcrição, já no modo do modelo dedicado. */
export function emptyFallback(filter: ProviderFilter): ProviderModelChoiceValue {
    return { provider: filter.onlyJev ? "jev" : null, model: null, variant: null, ...(filter.transcription ? { modo: "dedicado" as const } : {}) }
}

interface FallbackModelSectionProps extends ProviderFilter {
    /** Prefixo dos ids (o do principal + `-fallback`). */
    idPrefix: string
    value: ProviderModelChoiceValue | null
    onChange: (next: ProviderModelChoiceValue | null) => void
    providers: readonly AiProviderStatusDto[]
    errors?: { provider?: string; model?: string }
    readOnly?: boolean
}

/**
 * "Provedor de reserva (fallback)" de um seletor de IA: interruptor que revela o MESMO seletor de
 * provedor/modelo do principal (mesmo filtro). Um único fallback, tentado uma vez.
 */
export function FallbackModelSection({ idPrefix, value, onChange, providers, errors, readOnly = false, ...filter }: FallbackModelSectionProps) {
    const reduced = useReducedMotion()
    const enabled = value !== null
    return (
        <div className="space-y-3">
            <ToggleCard
                id={`${idPrefix}-enabled`}
                label={filter.onlyJev ? "Usar um modelo de reserva (fallback)" : "Usar um provedor de reserva (fallback)"}
                description={FALLBACK_HINT}
                checked={enabled}
                onCheckedChange={(checked) => onChange(checked ? emptyFallback(filter) : null)}
                disabled={readOnly}
                onLabel="Ligado"
                offLabel="Desligado"
            />
            <AnimatePresence initial={false}>
                {value && (
                    <motion.div
                        key="fallback"
                        initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                        animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                        exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                    >
                        <div className="rounded-xl border border-dashed border-default p-3" role="group" aria-label="Provedor de reserva">
                            <ProviderModelFields
                                idPrefix={idPrefix}
                                value={value}
                                onChange={(patch) => onChange({ ...value, ...patch })}
                                providers={providers}
                                errors={errors}
                                providerLabel="Provedor de reserva"
                                modelLabel="Modelo de reserva"
                                readOnly={readOnly}
                                {...filter}
                            />
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
