"use client"

import { useEffect, useRef } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Button, IconButton } from "@/components/zaturno/button"
import type { AiProviderStatusDto } from "@/lib/ai/providers"
import { ProviderModelFields, type ProviderFilter, type ProviderModelChoiceValue } from "./ProviderModelFields"
import { useStableKeys } from "./useStableKeys"

export const FALLBACK_HINT =
    "Usados só quando a tentativa anterior falha no provedor: credencial recusada, provedor não configurado, limite de uso, indisponibilidade ou tempo esgotado. A lista é tentada em ordem e cada item tem o próprio tempo-limite."

/** Fallback recém-adicionado: vazio (exige provedor e modelo); na transcrição, já no modo do modelo dedicado. */
export function emptyFallback(filter: ProviderFilter): ProviderModelChoiceValue {
    return { provider: filter.onlyJev ? "jev" : null, model: null, variant: null, ...(filter.transcription ? { modo: "dedicado" as const } : {}) }
}

/** "1º fallback", "2º fallback"… — a posição é a ordem das tentativas. */
export const fallbackLabel = (index: number) => `${index + 1}º fallback`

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
 * "Provedores de reserva (fallback)" de um seletor de IA: lista ORDENADA e sem limite, cada item com o
 * MESMO seletor de provedor/modelo do principal (mesmo filtro) e o botão de remover. Nasce vazia; o
 * botão "Adicionar fallback" inclui um item vazio no fim. Itens entram e saem com animação.
 */
export function FallbackListSection({ idPrefix, value, onChange, providers, errors = [], readOnly = false, ...filter }: FallbackListSectionProps) {
    const reduced = useReducedMotion()
    const keys = useStableKeys(value.length)
    const addRef = useRef<HTMLButtonElement>(null)
    const focusIndex = useRef<number | null>(null)
    const itemRefs = useRef(new Map<string, HTMLDivElement>())

    useEffect(() => {
        if (focusIndex.current === null) return
        const key = keys.list[focusIndex.current]
        focusIndex.current = null
        if (key) itemRefs.current.get(key)?.focus()
    })

    const add = () => {
        keys.add()
        focusIndex.current = value.length
        onChange([...value, emptyFallback(filter)])
    }
    const remove = (index: number) => {
        keys.remove(index)
        onChange(value.filter((_, position) => position !== index))
        addRef.current?.focus()
    }
    const update = (index: number, patch: Partial<ProviderModelChoiceValue>) => onChange(value.map((item, position) => (position === index ? { ...item, ...patch } : item)))
    const motionProps = {
        initial: reduced ? { opacity: 0 } : { opacity: 0, height: 0 },
        animate: reduced ? { opacity: 1 } : { opacity: 1, height: "auto" },
        exit: reduced ? { opacity: 0 } : { opacity: 0, height: 0 },
        transition: { duration: 0.2 },
    }

    return (
        <section className="space-y-3" aria-labelledby={`${idPrefix}-title`}>
            <div className="space-y-1">
                <p id={`${idPrefix}-title`} className="text-sm font-medium">
                    {filter.onlyJev ? "Modelos de reserva (fallback)" : "Provedores de reserva (fallback)"}
                </p>
                <p className="text-xs text-muted-foreground">{FALLBACK_HINT}</p>
            </div>
            <AnimatePresence initial={false}>
                {value.length === 0 && (
                    <motion.p key="vazio" {...motionProps} className="overflow-hidden text-xs text-muted-foreground" role="status">
                        Sem fallback: se o principal falhar, o uso falha.
                    </motion.p>
                )}
            </AnimatePresence>
            <ol className="space-y-3" aria-label={filter.onlyJev ? "Modelos de reserva" : "Provedores de reserva"}>
                <AnimatePresence initial={false}>
                    {value.map((item, index) => {
                        const key = keys.list[index] ?? `item-${index}`
                        return (
                            <motion.li key={key} {...motionProps} className="overflow-hidden">
                                <div
                                    ref={(node) => {
                                        if (node) itemRefs.current.set(key, node)
                                        else itemRefs.current.delete(key)
                                    }}
                                    tabIndex={-1}
                                    className="space-y-3 rounded-xl border border-dashed border-default p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    role="group"
                                    aria-label={fallbackLabel(index)}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{fallbackLabel(index)}</span>
                                        {!readOnly && <IconButton icon="trash-2" size="sm" label={`Remover ${fallbackLabel(index)}`} onClick={() => remove(index)} />}
                                    </div>
                                    <ProviderModelFields
                                        idPrefix={`${idPrefix}-${index + 1}`}
                                        value={item}
                                        onChange={(patch) => update(index, patch)}
                                        providers={providers}
                                        errors={errors[index]}
                                        providerLabel={`Provedor do ${fallbackLabel(index)}`}
                                        modelLabel={`Modelo do ${fallbackLabel(index)}`}
                                        readOnly={readOnly}
                                        {...filter}
                                    />
                                </div>
                            </motion.li>
                        )
                    })}
                </AnimatePresence>
            </ol>
            {!readOnly && (
                <Button ref={addRef} size="sm" fullWidth iconBefore="plus" onClick={add}>
                    Adicionar fallback
                </Button>
            )}
        </section>
    )
}
