"use client"

import { useFieldArray, type UseFormReturn } from "react-hook-form"
import { Button, IconButton } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { CHAPTER_TITLE_MAX } from "../constants"
import type { LessonFormValues } from "../schemas/lesson-form.schema"
import { formatMmss } from "../utils/chapters"

interface LessonChaptersEditorProps {
    form: UseFormReturn<LessonFormValues>
    /** Momento atual da prévia do vídeo (segundos), ou `null` sem prévia. */
    currentTime: () => number | null
}

/** Capítulos opcionais: título e início em mm:ss (digitado ou "Usar momento atual" da prévia). */
export function LessonChaptersEditor({ form, currentTime }: LessonChaptersEditorProps) {
    const { control, register, setValue, formState } = form
    const { fields, append, remove } = useFieldArray({ control, name: "capitulos" })
    const errors = formState.errors.capitulos

    return (
        <section className="space-y-3" aria-label="Capítulos">
            <div>
                <h3 className="text-heading-xsmall text-default">Capítulos</h3>
                <p className="text-body text-subtle">Opcionais. Aparecem em ordem de tempo, clicáveis, ao lado do vídeo.</p>
            </div>
            {fields.map((field, index) => (
                <div key={field.id} className="grid gap-3 rounded-lg border border-default p-3 sm:grid-cols-[2fr_1fr_auto] sm:items-start">
                    <TextField label="Título do capítulo" maxLength={CHAPTER_TITLE_MAX} error={errors?.[index]?.titulo?.message} {...register(`capitulos.${index}.titulo`)} />
                    <div className="space-y-1">
                        <TextField label="Início" placeholder="mm:ss" inputMode="numeric" error={errors?.[index]?.inicio?.message} {...register(`capitulos.${index}.inicio`)} />
                        <Button
                            size="sm"
                            appearance="link"
                            onClick={() => {
                                const time = currentTime()
                                if (time !== null) setValue(`capitulos.${index}.inicio`, formatMmss(time), { shouldDirty: true, shouldValidate: true })
                            }}
                        >
                            Usar momento atual
                        </Button>
                    </div>
                    <IconButton icon="trash-2" label={`Remover o capítulo ${index + 1}`} appearance="subtle" className="sm:mt-6" onClick={() => remove(index)} />
                </div>
            ))}
            <Button size="sm" iconBefore="plus" onClick={() => append({ titulo: "", inicio: "" }, { shouldFocus: true })}>
                Adicionar capítulo
            </Button>
        </section>
    )
}
