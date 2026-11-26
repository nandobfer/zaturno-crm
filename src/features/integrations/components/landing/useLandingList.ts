"use client"

import { useFieldArray, type FieldArray, type FieldArrayPath } from "react-hook-form"
import type { LandingForm, LandingFormApi } from "./landing-form"

/** Qualquer lista do rascunho (landing e páginas dos agentes, ZC-58). */
export type LandingListName = FieldArrayPath<LandingForm>

/** Lista do rascunho: adicionar no fim, remover, reordenar pela ordem de ids do arraste e o erro da lista. */
export function useLandingList<N extends LandingListName>(form: LandingFormApi, name: N) {
    const list = useFieldArray({ control: form.control, name, keyName: "key" })
    const reorder = (keys: string[]) => {
        const values = form.getValues(name) as unknown[]
        const position = new Map(list.fields.map((field, index) => [field.key, index]))
        list.replace(keys.map((key) => values[position.get(key)!]) as FieldArray<LandingForm, N>[])
    }
    const state = form.getFieldState(name, form.formState)
    // Erro da lista inteira (mínimo/máximo) fica em `root` ou na própria mensagem do array.
    const error = state.error?.message ?? (state.error as { root?: { message?: string } } | undefined)?.root?.message
    return { fields: list.fields, append: list.append, remove: list.remove, reorder, error }
}
