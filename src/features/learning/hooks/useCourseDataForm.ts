"use client"

import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { toast } from "sonner"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { courseDataSchema, type CourseDataInput } from "../schemas/learning.schema"
import type { CourseDetailDto } from "../types"
import { useCourseMutations } from "./useLearningMutations"

export const courseToFormValues = (course: CourseDetailDto): CourseDataInput => ({
    titulo: course.titulo,
    slug: course.slug,
    categoriaId: course.categoriaId,
    descricao: course.descricao,
    icone: course.icone,
    boasVindas: course.boasVindas,
})

/**
 * Formulário da aba Dados (react-hook-form + o mesmo schema Zod da API). Salvar grava tudo menos a capa (que grava
 * na hora). Se o endereço mudou, `onSlugChanged` leva a tela para o endereço novo.
 */
export function useCourseDataForm(course: CourseDetailDto, onSlugChanged: (slug: string) => void) {
    const { update } = useCourseMutations(course.slug)
    const form = useForm<CourseDataInput>({ resolver: zodResolver(courseDataSchema), defaultValues: courseToFormValues(course), mode: "onChange" })
    const { reset, setError, handleSubmit, formState } = form

    // Depois de salvar (ou de uma atualização em tempo real sem edição em andamento) o formulário acompanha o servidor.
    useEffect(() => {
        if (!form.formState.isDirty) reset(courseToFormValues(course))
        // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando o curso muda no servidor
    }, [course])

    /** Valida e salva; devolve se gravou (o aviso de alterações não salvas só segue se gravou). */
    const submit = async (): Promise<boolean> => {
        let saved = false
        await handleSubmit(async (values) => {
            try {
                const result = await update.mutateAsync(values)
                reset(courseToFormValues(result))
                toast.success("Curso salvo.")
                saved = true
                if (result.slug !== course.slug) onSlugChanged(result.slug)
            } catch (error) {
                if (!applyServerFieldErrors(setError, error, ["titulo", "slug", "categoriaId", "descricao", "icone"])) toast.error(apiErrorMessage(error, "Não foi possível salvar o curso."))
            }
        })()
        return saved
    }

    return { form, save: () => void submit(), submit, discard: () => reset(courseToFormValues(course)), isDirty: formState.isDirty, isSaving: update.isPending }
}
