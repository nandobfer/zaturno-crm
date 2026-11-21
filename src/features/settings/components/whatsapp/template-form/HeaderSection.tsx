"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Braces, Heading } from "lucide-react"
import { Controller, useWatch } from "react-hook-form"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionTabs } from "@/components/crm/option-tabs"
import { MEDIA_FORMATS, TEMPLATE_LIMITS, type HeaderType, type MediaFormat } from "../../../schemas/whatsapp-template.schema"
import { variableTokens } from "../../../utils/template-variables"
import { CharCount, FormSection, useTemplateForm } from "./FormSection"
import { FieldMessage } from "@/components/crm/field"
import { MediaDropzone } from "./MediaDropzone"

const HEADER_OPTIONS: Array<{ value: HeaderType; label: string }> = [
    { value: "NONE", label: "Nenhum" },
    { value: "TEXT", label: "Texto" },
    { value: "IMAGE", label: "Imagem" },
    { value: "VIDEO", label: "Vídeo" },
    { value: "DOCUMENT", label: "Documento" },
]

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.18 } }

/** Cabeçalho opcional: texto (até 60 caracteres, uma variável) ou mídia com arquivo de exemplo. */
export function HeaderSection({ editing, disabled }: { editing: boolean; disabled: boolean }) {
    const { control, formState, setValue } = useTemplateForm()
    const headerType = (useWatch({ control, name: "headerType" }) ?? "NONE") as HeaderType
    const headerText = useWatch({ control, name: "headerText" }) ?? ""
    const hasVariable = variableTokens(headerText).length > 0
    const isMedia = MEDIA_FORMATS.includes(headerType as MediaFormat)
    const errors = formState.errors

    return (
        <FormSection icon={Heading} title="Cabeçalho" optional description="Aparece em destaque no topo da mensagem.">
            <Controller
                control={control}
                name="headerType"
                render={({ field }) => (
                    <OptionTabs
                        options={HEADER_OPTIONS}
                        value={(field.value ?? "NONE") as HeaderType}
                        onChange={(value) => {
                            field.onChange(value)
                            setValue("headerMedia", null, { shouldValidate: true })
                        }}
                        aria-label="Tipo de cabeçalho"
                        disabled={disabled}
                        className="w-full"
                    />
                )}
            />
            <AnimatePresence initial={false} mode="wait">
                {headerType === "TEXT" && (
                    <motion.div key="text" {...reveal} className="space-y-3 overflow-hidden">
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <Label htmlFor="template-header-text">Texto do cabeçalho</Label>
                                <CharCount value={headerText} max={TEMPLATE_LIMITS.headerText} />
                            </div>
                            <div className="flex gap-2">
                                <Controller
                                    control={control}
                                    name="headerText"
                                    render={({ field }) => (
                                        <Input
                                            id="template-header-text"
                                            {...field}
                                            value={field.value ?? ""}
                                            disabled={disabled}
                                            placeholder="ex.: Sua cotação está pronta"
                                            aria-invalid={Boolean(errors.headerText) || undefined}
                                        />
                                    )}
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={disabled || hasVariable}
                                    title={hasVariable ? "O cabeçalho aceita uma variável" : "Inserir a variável {{1}}"}
                                    onClick={() => setValue("headerText", `${headerText}{{1}}`, { shouldValidate: true, shouldDirty: true })}
                                >
                                    <Braces className="h-3.5 w-3.5" aria-hidden /> Variável
                                </Button>
                            </div>
                            <FieldMessage message={errors.headerText?.message} />
                        </div>
                        <AnimatePresence initial={false}>
                            {hasVariable && (
                                <motion.div key="example" {...reveal} className="space-y-1.5 overflow-hidden">
                                    <Label htmlFor="template-header-example">Exemplo de {"{{1}}"}</Label>
                                    <Controller
                                        control={control}
                                        name="headerExample"
                                        render={({ field }) => (
                                            <Input id="template-header-example" {...field} value={field.value ?? ""} disabled={disabled} placeholder="ex.: Maria" aria-invalid={Boolean(errors.headerExample) || undefined} />
                                        )}
                                    />
                                    <FieldMessage message={errors.headerExample?.message} />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                )}
                {isMedia && (
                    <motion.div key={`media-${headerType}`} {...reveal} className="space-y-1.5 overflow-hidden">
                        {editing && <p className="text-xs text-muted-foreground">Para salvar alterações, a Meta exige enviar o arquivo de exemplo de novo.</p>}
                        <Controller
                            control={control}
                            name="headerMedia"
                            render={({ field }) => (
                                <MediaDropzone
                                    format={headerType as MediaFormat}
                                    value={field.value ? { mediaHandle: field.value.mediaHandle ?? "", fileName: field.value.fileName ?? "", mimeType: field.value.mimeType ?? "", previewUrl: field.value.previewUrl ?? null } : null}
                                    onChange={(media) => field.onChange(media)}
                                    invalid={Boolean(errors.headerMedia)}
                                    disabled={disabled}
                                />
                            )}
                        />
                        <FieldMessage message={errors.headerMedia?.message} />
                    </motion.div>
                )}
            </AnimatePresence>
        </FormSection>
    )
}
