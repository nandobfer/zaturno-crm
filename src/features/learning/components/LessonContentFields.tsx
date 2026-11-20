"use client"

import { Controller, type UseFormReturn } from "react-hook-form"
import { Checkbox, CheckboxGroup } from "@/components/zaturno/checkbox"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { LEARNED_DETAIL_MAX, LEARNED_TITLE_MAX, LESSON_DESCRIPTION_MAX, LESSON_TITLE_MAX } from "../constants"
import type { LessonFormValues } from "../schemas/lesson-form.schema"
import { CRM_SCREENS } from "../utils/crm-screens"
import type { LessonPublishField } from "../utils/publish-requirements"

interface LessonContentFieldsProps {
    form: UseFormReturn<LessonFormValues>
    /** Campos destacados porque falta algo para publicar. */
    missing: ReadonlySet<LessonPublishField>
}

const REQUIRED = "Obrigatório para publicar."

/** Título, descrição, "O que você vai aprender" (3 itens) e as telas do CRM que a aula ensina. */
export function LessonContentFields({ form, missing }: LessonContentFieldsProps) {
    const { register, control, watch, formState } = form
    const { errors } = formState
    const descricao = watch("descricao") ?? ""

    return (
        <div className="space-y-4">
            <TextField label="Título" isRequired maxLength={LESSON_TITLE_MAX} error={errors.titulo?.message ?? (missing.has("titulo") ? REQUIRED : undefined)} {...register("titulo")} />
            <TextArea label="Descrição" isRequired showCount maxLength={LESSON_DESCRIPTION_MAX} rows={3} value={descricao} error={errors.descricao?.message ?? (missing.has("descricao") ? REQUIRED : undefined)} {...register("descricao")} />

            <fieldset className="space-y-3" data-invalid={missing.has("aprendizados") ? "true" : undefined}>
                <legend className="text-heading-xsmall text-default">O que você vai aprender</legend>
                {[0, 1, 2].map((index) => {
                    const item = errors.aprendizados?.[index]
                    const empty = missing.has("aprendizados") ? REQUIRED : undefined
                    return (
                        <div key={index} className="grid gap-3 sm:grid-cols-[1fr_2fr]">
                            <TextField label={`Item ${index + 1}: título`} isRequired maxLength={LEARNED_TITLE_MAX} error={item?.titulo?.message ?? (watch(`aprendizados.${index}.titulo`) ? undefined : empty)} {...register(`aprendizados.${index}.titulo`)} />
                            <TextField label={`Item ${index + 1}: detalhe`} isRequired maxLength={LEARNED_DETAIL_MAX} error={item?.detalhe?.message ?? (watch(`aprendizados.${index}.detalhe`) ? undefined : empty)} {...register(`aprendizados.${index}.detalhe`)} />
                        </div>
                    )
                })}
            </fieldset>

            <Controller
                control={control}
                name="telas"
                render={({ field }) => (
                    <CheckboxGroup label="Telas que esta aula ensina" helperText="O botão de ajuda sugere a aula nessas telas do CRM.">
                        <Checkbox label="Nenhuma (visão geral)" checked={field.value.length === 0} onCheckedChange={() => field.onChange([])} />
                        {CRM_SCREENS.map((screen) => (
                            <Checkbox
                                key={screen.href}
                                label={screen.label}
                                checked={field.value.includes(screen.href)}
                                onCheckedChange={(checked) => field.onChange(checked === true ? [...field.value, screen.href] : field.value.filter((href) => href !== screen.href))}
                            />
                        ))}
                    </CheckboxGroup>
                )}
            />
        </div>
    )
}
