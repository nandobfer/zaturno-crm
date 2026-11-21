"use client"

import type { FieldValues, Path, PathValue, UseFormReturn } from "react-hook-form"
import { suggestCompanySlug } from "../utils/slug"

/**
 * Registro do nome da empresa que sugere o identificador na URL enquanto a pessoa não edita o slug à mão (ZC-11).
 * Depois de editado (campo "sujo"), o slug é dela e o nome não mexe mais nele.
 */
export function useCompanySlugSuggestion<T extends FieldValues>(form: UseFormReturn<T>, nomePath: Path<T>, slugPath: Path<T>) {
    return form.register(nomePath, {
        onChange: (event: { target: { value: string } }) => {
            if (form.getFieldState(slugPath).isDirty) return
            const slug = suggestCompanySlug(event.target.value)
            form.setValue(slugPath, slug as PathValue<T, Path<T>>, { shouldValidate: slug !== "" })
        },
    })
}
