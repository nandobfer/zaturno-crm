"use client"

import { useEffect, useMemo } from "react"
import { useForm, useWatch, type DefaultValues, type FieldValues, type Resolver } from "react-hook-form"
import { toast } from "sonner"
import { apiErrorCode, apiErrorDetails, apiErrorMessage } from "@/lib/api"
import { useSaveClassificador } from "../../hooks/useClassificador"
import { previewSchema, type PreviewInput, type SettingsPatch } from "../../schemas"
import type { ClassificadorSettingsDto } from "../../types"

/**
 * Formulário de uma aba do Classificador: carrega o salvo, avisa as abas sobre alterações, monta o
 * rascunho da prévia (seção em edição + o resto salvo) e grava só a seção. `CLASS_IN_USE` (409) fica
 * com quem chama, para confirmar a exclusão da classe.
 */
export function useClassificadorSection<T extends FieldValues>(options: {
    resolver: Resolver<T>
    saved: T
    settings: ClassificadorSettingsDto
    onDirtyChange: (dirty: boolean) => void
    toPatch: (values: T) => SettingsPatch
    /** Rascunho da prévia (validado pelo `previewSchema`; inválido = sem prévia). */
    toDraft: (values: T, config: ClassificadorSettingsDto["config"]) => unknown
    onConflict?: (details: unknown, retry: () => void) => void
}) {
    const { resolver, saved, settings, onDirtyChange, toPatch, toDraft, onConflict } = options
    const form = useForm<T>({ resolver, mode: "onChange", defaultValues: saved as DefaultValues<T> })
    const save = useSaveClassificador()
    const dirty = form.formState.isDirty
    // Reinicia só quando o CONTEÚDO salvo muda: quem chama pode montar `saved` a cada render, e o
    // reset por referência entrava em loop com o `useFieldArray` (React #185) e apagava o digitado.
    const savedKey = JSON.stringify(saved)
    useEffect(() => {
        form.reset(JSON.parse(savedKey) as T)
    }, [savedKey, form])
    useEffect(() => {
        onDirtyChange(dirty)
        return () => onDirtyChange(false)
    }, [dirty, onDirtyChange])

    const values = useWatch({ control: form.control }) as T
    const serialized = JSON.stringify(values)
    const draft = useMemo<PreviewInput | null>(() => {
        const parsed = previewSchema.safeParse(toDraft(JSON.parse(serialized) as T, settings.config))
        return parsed.success ? parsed.data : null
        // eslint-disable-next-line react-hooks/exhaustive-deps -- o rascunho muda pelos valores serializados
    }, [serialized, settings.config])

    const persist = (patch: SettingsPatch) =>
        save.mutateAsync(patch).catch((error: unknown) => {
            if (apiErrorCode(error) === "CLASS_IN_USE" && onConflict) {
                onConflict(apiErrorDetails<unknown>(error), () => void persist({ ...patch, confirmar: true }))
                return null
            }
            toast.error(apiErrorMessage(error, "Não foi possível salvar."))
            return null
        })

    const submit = form.handleSubmit(async (current) => {
        await persist(toPatch(current))
    })
    return { form, dirty, draft, submit, pending: save.isPending, undo: () => form.reset(JSON.parse(savedKey) as T) }
}
