"use client"

import { useEffect } from "react"
import { useForm, type DefaultValues, type FieldValues, type Resolver } from "react-hook-form"
import type { SalesAgentSectionInput } from "../../schemas"
import { useSaveSalesAgentSections } from "../../hooks/useSalesAgent"

type SectionKey = keyof SalesAgentSectionInput

/**
 * Formulário de uma seção da configuração do agente (cada aba salva a sua): carrega o salvo, avisa
 * as abas sobre alterações não salvas e grava só a seção.
 */
export function useSectionForm<T extends FieldValues>(
    section: SectionKey,
    resolver: Resolver<T>,
    saved: T,
    onDirtyChange: (dirty: boolean) => void,
    /** Listas ficam embrulhadas (`{ itens }`) no formulário: desembrulha ao salvar e embrulha a resposta. */
    mapping: { toSection?: (values: T) => unknown; fromSection?: (value: unknown) => T } = {},
) {
    const form = useForm<T>({ resolver, mode: "onChange", defaultValues: saved as DefaultValues<T> })
    const save = useSaveSalesAgentSections()
    const dirty = form.formState.isDirty
    useEffect(() => {
        form.reset(saved)
    }, [saved, form])
    useEffect(() => {
        onDirtyChange(dirty)
        return () => onDirtyChange(false)
    }, [dirty, onDirtyChange])
    const submit = form.handleSubmit(async (values) => {
        const payload = mapping.toSection ? mapping.toSection(values) : values
        const result = await save.mutateAsync({ [section]: payload } as SalesAgentSectionInput).catch(() => null)
        if (result) form.reset(mapping.fromSection ? mapping.fromSection(result.config[section]) : (result.config[section] as unknown as T))
    })
    return { form, dirty, submit, pending: save.isPending, undo: () => form.reset(saved) }
}

/** Mesma seção como objeto embrulhado (listas: `{ itens }`), para o react-hook-form. */
export interface Wrapped<T> {
    itens: T[]
}
