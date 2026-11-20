"use client"

import { useEffect, useMemo, useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowLeft, Paperclip, SendHorizontal, Wand2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { templateFieldsSchema, type TemplateFieldsInput } from "../../schemas"
import type { TemplateDraft } from "../../hooks/useSendTemplate"
import type { SendableTemplateDto } from "../../types"
import { formatBytes, validateMediaFile, MEDIA_RULES } from "../../utils/media-rules"
import { MEDIA_HEADER_TYPE, missingFields, templateFields, type TemplateField } from "../../utils/template-fill"
import { TemplateMessagePreview } from "./TemplateMessagePreview"
import { Field, FieldMessage } from "@/components/crm/field"

export interface TemplateShortcut {
    label: string
    value: string
}

type FormValues = Omit<TemplateFieldsInput, "midiaCabecalho">

interface TemplateFillFormProps {
    template: SendableTemplateDto
    shortcuts: TemplateShortcut[]
    submitting: boolean
    onBack: () => void
    onSubmit: (draft: TemplateDraft) => void
}

const pathOf = (field: TemplateField, buttonPosition: number) =>
    field.kind === "body" ? (`parametros.${field.number}` as const) : field.kind === "header" ? (`parametrosCabecalho.${field.number}` as const) : (`parametrosBotoes.${buttonPosition}.value` as const)

function defaults(template: SendableTemplateDto, fields: TemplateField[]): FormValues {
    const buttons = fields.filter((field) => field.kind === "button")
    return {
        templateId: template.templateId,
        templateName: template.name,
        language: template.language,
        parametros: Object.fromEntries(fields.filter((field) => field.kind === "body").map((field) => [String(field.kind === "body" ? field.number : 0), field.example])),
        ...(fields.some((field) => field.kind === "header")
            ? { parametrosCabecalho: Object.fromEntries(fields.filter((field) => field.kind === "header").map((field) => [String(field.kind === "header" ? field.number : 0), field.example])) }
            : {}),
        ...(buttons.length ? { parametrosBotoes: buttons.map((field) => (field.kind === "button" ? { index: field.index, subType: field.subType, value: field.example } : { index: 0, subType: "url" as const, value: "" })) } : {}),
    }
}

/** Etapa 2: variáveis (com atalhos do CRM), arquivo do cabeçalho e prévia ao vivo. */
export function TemplateFillForm({ template, shortcuts, submitting, onBack, onSubmit }: TemplateFillFormProps) {
    const fields = useMemo(() => templateFields(template), [template])
    const schema = useMemo(
        () =>
            templateFieldsSchema.omit({ midiaCabecalho: true }).superRefine((values, issue) => {
                let buttonPosition = -1
                const missing = new Set(missingFields(template, values).map((field) => field.key))
                for (const field of fields) {
                    if (field.kind === "button") buttonPosition += 1
                    if (missing.has(field.key)) issue.addIssue({ code: "custom", path: pathOf(field, buttonPosition).split("."), message: "Preencha este campo" })
                }
            }),
        [template, fields],
    )
    const form = useForm<FormValues>({ resolver: zodResolver(schema) as never, defaultValues: defaults(template, fields), mode: "onChange" })
    const values = form.watch()
    const [file, setFile] = useState<File | null>(null)
    const [fileError, setFileError] = useState<string | null>(null)
    const [preview, setPreview] = useState<string | null>(null)
    const mediaType = template.header && template.header.format !== "TEXT" ? MEDIA_HEADER_TYPE[template.header.format] : null

    useEffect(() => {
        if (!file || typeof URL.createObjectURL !== "function") return
        const url = URL.createObjectURL(file)
        setPreview(url)
        return () => URL.revokeObjectURL(url)
    }, [file])

    const chooseFile = (chosen: File | undefined) => {
        if (!chosen || !mediaType) return
        const check = validateMediaFile({ mimeType: chosen.type, fileName: chosen.name, size: chosen.size }, mediaType)
        setFileError(check.ok ? null : check.message)
        setFile(check.ok ? chosen : null)
    }

    const submit = form.handleSubmit((data) => onSubmit({ template, fields: data, headerFile: file }))
    let buttonPosition = -1
    const needsFile = Boolean(mediaType) && !file

    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Trocar template
            </button>
            {mediaType && (
                <Field id="template-header-file" label="Arquivo do cabeçalho" error={fileError}>
                    <label htmlFor="template-header-file" className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2.5 text-sm hover:bg-muted">
                        <Paperclip className="h-4 w-4 text-muted-foreground" aria-hidden />
                        {file ? `${file.name} · ${formatBytes(file.size)}` : `Escolher ${MEDIA_RULES[mediaType].label.toLowerCase()}`}
                    </label>
                    <input id="template-header-file" type="file" className="hidden" accept={MEDIA_RULES[mediaType].mimes.join(",")} onChange={(event) => chooseFile(event.target.files?.[0])} />
                </Field>
            )}
            {fields.length > 0 && (
                <div className={FORM_GRID}>
                    {fields.map((field) => {
                        if (field.kind === "button") buttonPosition += 1
                        const path = pathOf(field, buttonPosition)
                        const error = form.getFieldState(path, form.formState).error?.message
                        return (
                            <div key={field.key} className="space-y-1">
                                <Label htmlFor={`tpl-${field.key}`}>{field.label}</Label>
                                <div className="flex gap-1">
                                    <Input id={`tpl-${field.key}`} placeholder={field.example || "Valor"} aria-invalid={Boolean(error)} {...form.register(path)} />
                                    {shortcuts.length > 0 && (
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button type="button" variant="outline" size="icon" aria-label={`Inserir dado do CRM em ${field.label}`}>
                                                    <Wand2 aria-hidden />
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                {shortcuts.map((shortcut) => (
                                                    <DropdownMenuItem key={shortcut.label} onSelect={() => form.setValue(path, shortcut.value, { shouldValidate: true, shouldDirty: true })}>
                                                        <span className="flex-1">{shortcut.label}</span>
                                                        <span className="max-w-32 truncate text-xs text-muted-foreground">{shortcut.value}</span>
                                                    </DropdownMenuItem>
                                                ))}
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    )}
                                </div>
                                <FieldMessage message={error} />
                            </div>
                        )
                    })}
                </div>
            )}
            <TemplateMessagePreview template={template} values={{ parametros: values.parametros ?? {}, parametrosCabecalho: values.parametrosCabecalho, parametrosBotoes: values.parametrosBotoes }} headerPreviewUrl={file ? preview : null} headerFileName={file?.name ?? null} />
            <div className="flex justify-end">
                <Button type="submit" disabled={submitting || needsFile || !form.formState.isValid}>
                    <SendHorizontal aria-hidden /> Enviar template
                </Button>
            </div>
        </form>
    )
}
