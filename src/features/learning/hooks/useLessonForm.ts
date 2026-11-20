"use client"

import { useEffect, useMemo, useRef } from "react"
import { useForm, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { lessonToFormValues, makeLessonFormSchema, type LessonFormValues } from "../schemas/lesson-form.schema"
import type { LessonDto } from "../types"

/**
 * Formulário do painel da aula (react-hook-form + Zod). A validação dos capítulos usa a duração do vídeo
 * gravado. Quando a aula passa a existir (primeiro envio de vídeo) o que já foi digitado é preservado.
 */
export function useLessonForm(lesson: LessonDto | null, open: boolean) {
    const duration = lesson?.video?.duracaoSegundos ?? null
    // Os capítulos validam contra a duração do vídeo gravado; o resolver acompanha a duração.
    const resolver = useMemo(() => zodResolver(makeLessonFormSchema(duration)) as unknown as Resolver<LessonFormValues>, [duration])

    const form = useForm<LessonFormValues>({ resolver, defaultValues: lessonToFormValues(lesson), mode: "onChange" })
    const { reset, getValues, setValue, formState, trigger } = form
    const { isDirty } = formState
    const dirtyRef = useRef(isDirty)
    useEffect(() => {
        dirtyRef.current = isDirty
    }, [isDirty])
    const lastId = useRef<string | null>(lesson?.id ?? null)

    // Abriu outra aula (ou "Nova aula") ou o dado gravado mudou: sem edição em andamento, recomeça do gravado.
    // Com edição em andamento (ex.: o primeiro envio de vídeo criou a aula), o digitado é preservado.
    useEffect(() => {
        if (!open) return
        const id = lesson?.id ?? null
        const changed = lastId.current !== id
        lastId.current = id
        if (!dirtyRef.current) reset(lessonToFormValues(lesson))
        else if (changed && lesson && !getValues("titulo")) setValue("titulo", lesson.titulo, { shouldDirty: true })
        // eslint-disable-next-line react-hooks/exhaustive-deps -- reage à aula aberta e ao dado gravado
    }, [open, lesson])

    // A duração mudou (vídeo trocado): revalida os capítulos já digitados.
    useEffect(() => {
        if (open && getValues("capitulos").length > 0) void trigger("capitulos")
        // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando o vídeo muda
    }, [lesson?.video?.duracaoSegundos])

    return { form, isDirty }
}
