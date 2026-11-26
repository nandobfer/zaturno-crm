"use client"

import { useEffect } from "react"
import { useForm, useWatch, type DefaultValues, type FieldValues, type Path, type PathValue, type Resolver } from "react-hook-form"
import type { FallbackItemErrors } from "./FallbackListSection"
import type { ModelErrors, ModelValue } from "./ProviderModelCard"

const MODEL_KEYS = ["provider", "model", "variant", "temperature", "maxOutputTokens", "modo", "fallbacks"] as const

type ItemFieldErrors = { provider?: { message?: string }; model?: { message?: string } } | undefined

/** Erros do react-hook-form da lista de fallbacks (`fallbacks.{i}.provider`/`.model`) → erros por item. */
export function fallbackListErrors(errors: unknown): FallbackItemErrors[] {
    if (!errors || typeof errors !== "object") return []
    const list = Array.isArray(errors) ? (errors as ItemFieldErrors[]) : Object.entries(errors as Record<string, ItemFieldErrors>).reduce<ItemFieldErrors[]>((acc, [key, value]) => {
        if (/^\d+$/.test(key)) acc[Number(key)] = value
        return acc
    }, [])
    return Array.from(list, (item) => (item ? { provider: item.provider?.message, model: item.model?.message } : undefined))
}

/**
 * Formulário de um uso de IA: carrega o salvo, informa as abas sobre alterações e liga os campos
 * de provedor/modelo ao `ProviderModelCard`.
 */
export function useFeatureForm<T extends FieldValues & Pick<ModelValue, "provider" | "model"> & { enabled: boolean }>(resolver: Resolver<T>, defaults: T, saved: T | undefined, onDirtyChange: (dirty: boolean) => void) {
    const form = useForm<T>({ resolver, mode: "onChange", defaultValues: defaults as DefaultValues<T> })
    const dirty = form.formState.isDirty
    useEffect(() => {
        if (saved) form.reset(saved)
    }, [saved, form])
    useEffect(() => {
        onDirtyChange(dirty)
        return () => onDirtyChange(false)
    }, [dirty, onDirtyChange])

    const watched = useWatch({ control: form.control, name: MODEL_KEYS as unknown as Path<T>[] }) as unknown[]
    const modelValue: ModelValue = {
        provider: (watched[0] as ModelValue["provider"]) ?? null,
        model: (watched[1] as string | null) ?? null,
        variant: (watched[2] as string | null) ?? null,
        temperature: (watched[3] as number | null) ?? null,
        maxOutputTokens: (watched[4] as number | null) ?? null,
        ...(watched[5] ? { modo: watched[5] as NonNullable<ModelValue["modo"]> } : {}),
        // Todo uso com provedor/modelo tem a lista de fallbacks: ausente no salvo antigo = lista vazia.
        fallbacks: (watched[6] as ModelValue["fallbacks"]) ?? [],
    }
    const setModel = (patch: Partial<ModelValue>) => {
        for (const [key, value] of Object.entries(patch)) form.setValue(key as Path<T>, value as PathValue<T, Path<T>>, { shouldDirty: true, shouldValidate: true })
    }
    const errorOf = (key: string) => (form.formState.errors as Record<string, { message?: string } | undefined>)[key]?.message
    const modelErrors: ModelErrors = {
        provider: errorOf("provider"),
        model: errorOf("model"),
        temperature: errorOf("temperature"),
        maxOutputTokens: errorOf("maxOutputTokens"),
        fallbacks: fallbackListErrors((form.formState.errors as Record<string, unknown>).fallbacks),
    }
    return { form, dirty, modelValue, setModel, modelErrors, errorOf }
}
