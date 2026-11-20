"use client"

import { useMemo } from "react"
import { Controller, type UseFormReturn } from "react-hook-form"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Select } from "@/components/zaturno/select"
import { Switch } from "@/components/zaturno/switch"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { IconGridPicker } from "@/components/crm/icon-grid-picker"
import { COURSE_DESCRIPTION_MAX, COURSE_TITLE_MAX, LEARNING_ICONS } from "../constants"
import { useCourseMutations } from "../hooks/useLearningMutations"
import { uploadCoverFile } from "../hooks/useCoverUpload"
import { useCategories } from "../hooks/useLearningQueries"
import type { CourseDataInput } from "../schemas/learning.schema"
import type { CourseDetailDto } from "../types"
import { CoverUploadField } from "./CoverUploadField"

interface CourseDataTabProps {
    course: CourseDetailDto
    form: UseFormReturn<CourseDataInput>
    onSave: () => void
    onDiscard: () => void
    isSaving: boolean
}

/**
 * Título, endereço e categoria na mesma linha (endereço mais estreito, categoria à direita). Três colunas só de `xl` para cima:
 * o `xl` é medido pela janela, que perde a barra lateral e o recuo da página, e o endereço tem prefixo fixo e ajuda longa
 * (por isso a coluna dele tem mínimo de 14rem). Abaixo de `xl` são duas colunas e a categoria, sozinha, ocupa a linha inteira
 * (regra do FORM_GRID: campos não terminam antes do fim da linha).
 */
const TITLE_SLUG_CATEGORY_GRID =
    "grid items-start gap-4 sm:grid-cols-2 sm:[&>*:last-child]:col-span-2 xl:grid-cols-[minmax(0,1.4fr)_minmax(14rem,1.2fr)_minmax(0,1fr)] xl:[&>*:last-child]:col-span-1"

/** Aba Dados: título, endereço, categoria, descrição, ícone, capa (grava na hora) e marca de boas-vindas. */
export function CourseDataTab({ course, form, onSave, onDiscard, isSaving }: CourseDataTabProps) {
    const { data: categories } = useCategories()
    const { confirmCover, resetCover } = useCourseMutations(course.slug)
    const { register, control, watch, formState } = form
    const { errors, isDirty } = formState
    const descricao = watch("descricao") ?? ""
    const welcome = watch("boasVindas")
    const takesWelcome = welcome && !course.boasVindas && course.outroBoasVindas

    // Categoria desativada só aparece como o valor atual do curso.
    const options = useMemo(
        () => (categories ?? []).filter((category) => category.ativa || category.id === course.categoriaId).map((category) => ({ value: category.id, label: category.ativa ? category.nome : `${category.nome} (desativada)` })),
        [categories, course.categoriaId],
    )

    return (
        <form
            noValidate
            className="space-y-6"
            onSubmit={(event) => {
                event.preventDefault()
                onSave()
            }}
        >
            <div className="space-y-3">
                <div className={TITLE_SLUG_CATEGORY_GRID}>
                    <TextField label="Título" isRequired maxLength={COURSE_TITLE_MAX} error={errors.titulo?.message} {...register("titulo")} />
                    <TextField
                        label="Endereço (slug)"
                        isRequired
                        prefix="/aprender/cursos/"
                        helperText={course.status === "rascunho" ? "Editar o endereço troca o link do curso." : "Trocar o endereço faz os links antigos deste curso deixarem de funcionar."}
                        error={errors.slug?.message}
                        {...register("slug")}
                    />
                    <Controller
                        control={control}
                        name="categoriaId"
                        render={({ field }) => <Select label="Categoria" isRequired options={options} value={field.value} onValueChange={field.onChange} error={errors.categoriaId?.message} />}
                    />
                </div>
                <TextArea label="Descrição" isRequired showCount maxLength={COURSE_DESCRIPTION_MAX} rows={3} value={descricao} error={errors.descricao?.message} {...register("descricao")} />
            </div>
            <div className="grid items-start gap-6 md:grid-cols-2">
                <Controller
                    control={control}
                    name="icone"
                    render={({ field }) => <IconGridPicker label="Ícone" isRequired options={LEARNING_ICONS} value={field.value} onChange={field.onChange} error={errors.icone?.message} />}
                />
                <CoverUploadField
                    label="Capa"
                    url={course.capaUrl}
                    uploaded={course.capaEnviada}
                    automaticText="Usa a capa da primeira aula publicada."
                    resetLabel="Usar a da primeira aula"
                    onUpload={async (file) => {
                        const key = await uploadCoverFile({ slug: course.slug }, file)
                        await confirmCover.mutateAsync({ key, nomeArquivo: file.name })
                        toast.success("Capa do curso atualizada.")
                    }}
                    onReset={async () => {
                        await resetCover.mutateAsync()
                        toast.success("Capa do curso atualizada.")
                    }}
                />
            </div>
            <Controller
                control={control}
                name="boasVindas"
                render={({ field }) => (
                    // Switch à esquerda, centralizado na vertical com o título e a descrição (o rótulo do Switch fica só para o leitor de tela).
                    <div className="flex items-center gap-3">
                        <Switch id="course-welcome" label="Curso de boas-vindas" isLabelHidden aria-describedby="course-welcome-help" checked={field.value} onCheckedChange={field.onChange} />
                        <div className="min-w-0">
                            <label htmlFor="course-welcome" className="cursor-pointer text-body font-semibold text-default">
                                Curso de boas-vindas
                            </label>
                            <p id="course-welcome-help" className="text-body-small text-subtle">
                                {'A primeira aula deste curso aparece em "Comece por aqui" no início do Aprender. Só um curso tem a marca.'}
                            </p>
                        </div>
                    </div>
                )}
            />
            {takesWelcome && <Alert appearance="information">{`Hoje é "${course.outroBoasVindas!.titulo}". Ao salvar, a marca passa para este curso.`}</Alert>}
            <div className="flex justify-end gap-2 border-t border-default pt-4">
                <Button onClick={onDiscard} disabled={!isDirty || isSaving}>
                    Descartar
                </Button>
                <Button type="submit" appearance="primary" disabled={!isDirty} isLoading={isSaving}>
                    Salvar
                </Button>
            </div>
        </form>
    )
}
