"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { applyServerFieldErrors } from "@/lib/forms/server-errors"
import { FORM_GRID } from "@/components/crm/form-grid"
import { COURSE_TITLE_MAX } from "../constants"
import { useCourseMutations } from "../hooks/useLearningMutations"
import { courseCreateSchema, type CourseCreateInput } from "../schemas/learning.schema"
import type { CategoryDto } from "../services/category-service"
import { suggestCourseSlug } from "../utils/course-slug"
import { COURSES_PATH } from "./CourseRow"

interface NewCourseDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    categories: CategoryDto[]
    existingSlugs: string[]
}

/**
 * Janela "Novo curso". O endereço (slug) vem preenchido a partir do título e acompanha o título até a pessoa
 * editar o campo do endereço.
 */
export function NewCourseDialog({ open, onOpenChange, categories, existingSlugs }: NewCourseDialogProps) {
    const router = useRouter()
    const { create } = useCourseMutations()
    const [slugEdited, setSlugEdited] = useState(false)
    const form = useForm<CourseCreateInput>({ resolver: zodResolver(courseCreateSchema), defaultValues: { titulo: "", slug: "", categoriaId: "" }, mode: "onChange" })
    const { register, handleSubmit, control, setValue, setError, reset, formState } = form
    const { errors, isSubmitting } = formState
    const options = useMemo(() => categories.filter((category) => category.ativa).map((category) => ({ value: category.id, label: category.nome })), [categories])

    const titleField = register("titulo")
    const slugField = register("slug")

    const close = (next: boolean) => {
        if (!next) {
            reset()
            setSlugEdited(false)
        }
        onOpenChange(next)
    }

    const onSubmit = handleSubmit(async (values) => {
        try {
            const course = await create.mutateAsync(values)
            toast.success("Curso criado em rascunho. Agora envie o vídeo da primeira aula.")
            close(false)
            router.push(`${COURSES_PATH}/${course.slug}?aba=aulas`)
        } catch (error) {
            if (!applyServerFieldErrors(setError, error, ["titulo", "slug", "categoriaId"])) toast.error(apiErrorMessage(error, "Não foi possível criar o curso."))
        }
    })

    return (
        <Modal
            open={open}
            onOpenChange={close}
            title="Novo curso"
            description="O curso nasce em rascunho: só aparece no Aprender depois de publicado."
            footer={
                <>
                    <Button onClick={() => close(false)} disabled={isSubmitting}>
                        Cancelar
                    </Button>
                    <Button appearance="primary" type="submit" form="new-course-form" isLoading={isSubmitting}>
                        Criar curso
                    </Button>
                </>
            }
        >
            <form id="new-course-form" onSubmit={onSubmit} noValidate className={FORM_GRID}>
                <div className="sm:col-span-2">
                    <TextField
                        label="Título"
                        isRequired
                        maxLength={COURSE_TITLE_MAX}
                        error={errors.titulo?.message}
                        {...titleField}
                        onChange={(event) => {
                            void titleField.onChange(event)
                            if (!slugEdited) setValue("slug", suggestCourseSlug(event.target.value, existingSlugs), { shouldValidate: true })
                        }}
                    />
                </div>
                <div className="sm:col-span-2">
                    <TextField
                        label="Endereço (slug)"
                        isRequired
                        prefix="/aprender/cursos/"
                        helperText="Identifica o curso no endereço. Você pode editar."
                        error={errors.slug?.message}
                        {...slugField}
                        onChange={(event) => {
                            setSlugEdited(true)
                            void slugField.onChange(event)
                        }}
                    />
                </div>
                <div className="sm:col-span-2">
                    <Controller
                        control={control}
                        name="categoriaId"
                        render={({ field }) => <Select label="Categoria" isRequired options={options} value={field.value} onValueChange={field.onChange} error={errors.categoriaId?.message} />}
                    />
                </div>
            </form>
        </Modal>
    )
}
