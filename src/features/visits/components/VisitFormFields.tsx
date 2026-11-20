"use client"

import { Checkbox } from "@/components/ui/checkbox"
import { Field } from "@/components/crm/field"
import { Input } from "@/components/ui/input"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { VisitFormField } from "../utils/visit-form"
import { VisitPhotosField } from "./VisitPhotosField"

/** Respostas do formulário na tela: valores comuns e as fotos (Blob) dos campos "Fotos". */
export interface VisitFormAnswers {
    values: Record<string, unknown>
    photos: Record<string, Blob[]>
}

interface VisitFormFieldsProps {
    fields: readonly VisitFormField[]
    answers: VisitFormAnswers
    onChange: (answers: VisitFormAnswers) => void
    errors: Record<string, string | undefined>
}

const label = (field: VisitFormField) => (field.obrigatorio ? field.nome : `${field.nome} (opcional)`)

/** Formulário da visita da empresa (Configurações › Carteira › Visitas), na ordem definida (issue #51). */
export function VisitFormFields({ fields, answers, onChange, errors }: VisitFormFieldsProps) {
    const set = (id: string, value: unknown) => onChange({ ...answers, values: { ...answers.values, [id]: value } })
    return (
        <div className="space-y-4">
            {fields.map((field) => {
                const id = `visita-campo-${field.id}`
                const value = answers.values[field.id]
                const error = errors[field.id]
                return (
                    <Field key={field.id} labelClassName="text-xs font-semibold" id={id} label={label(field)} error={error}>
                        {field.tipo === "texto" && <Input id={id} value={(value as string | undefined) ?? ""} onChange={(event) => set(field.id, event.target.value)} maxLength={200} />}
                        {field.tipo === "texto_longo" && <Textarea id={id} value={(value as string | undefined) ?? ""} onChange={(event) => set(field.id, event.target.value)} maxLength={2000} rows={3} />}
                        {field.tipo === "numero" && (
                            <Input
                                id={id}
                                type="number"
                                inputMode="decimal"
                                value={value === null || value === undefined ? "" : String(value)}
                                onChange={(event) => set(field.id, event.target.value === "" ? null : Number(event.target.value))}
                            />
                        )}
                        {field.tipo === "sim_nao" && (
                            <OptionTabs
                                id={id}
                                aria-label={field.nome}
                                options={[
                                    { value: "sim", label: "Sim" },
                                    { value: "nao", label: "Não" },
                                ]}
                                value={value === true ? "sim" : value === false ? "nao" : ("" as "sim")}
                                onChange={(next) => set(field.id, next === "sim")}
                            />
                        )}
                        {field.tipo === "escolha" &&
                            (field.opcoes.length <= 4 ? (
                                <OptionTabs id={id} aria-label={field.nome} options={field.opcoes.map((option) => ({ value: option, label: option }))} value={(value as string | undefined) ?? ""} onChange={(next) => set(field.id, next)} />
                            ) : (
                                <Select value={(value as string | undefined) || undefined} onValueChange={(next) => set(field.id, next)}>
                                    <SelectTrigger id={id} className="h-10 w-full" aria-invalid={Boolean(error) || undefined}>
                                        <SelectValue placeholder="Escolha uma opção" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {field.opcoes.map((option) => (
                                            <SelectItem key={option} value={option}>
                                                {option}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            ))}
                        {field.tipo === "multipla" && (
                            <div id={id} role="group" aria-label={field.nome} className="grid gap-2 sm:grid-cols-2">
                                {field.opcoes.map((option) => {
                                    const list = (value as string[] | undefined) ?? []
                                    const checked = list.includes(option)
                                    return (
                                        <label key={option} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                                            <Checkbox checked={checked} onCheckedChange={(on) => set(field.id, on ? [...list, option] : list.filter((item) => item !== option))} />
                                            {option}
                                        </label>
                                    )
                                })}
                            </div>
                        )}
                        {field.tipo === "fotos" && <VisitPhotosField id={id} value={answers.photos[field.id] ?? []} onChange={(blobs) => onChange({ ...answers, photos: { ...answers.photos, [field.id]: blobs } })} invalid={Boolean(error)} />}
                    </Field>
                )
            })}
        </div>
    )
}

/** Respostas para validar com `visitAnswersSchema` (fotos contam pela quantidade). */
export function answersForValidation(fields: readonly VisitFormField[], answers: VisitFormAnswers): Record<string, unknown> {
    const out: Record<string, unknown> = {}
    for (const field of fields) {
        if (field.tipo === "fotos") out[field.id] = (answers.photos[field.id] ?? []).map((_, index) => `foto-${index}`)
        else {
            const value = answers.values[field.id]
            out[field.id] = typeof value === "string" && value.trim() === "" ? (field.obrigatorio ? "" : null) : value
        }
    }
    return out
}
