"use client"

import { useEffect, useRef, useState } from "react"
import { Lock, Loader2, Save, Trash2 } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { FORM_GRID } from "@/components/crm/form-grid"
import { ImageDropzone } from "@/components/ui/image-dropzone"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { PROPOSAL_IMAGE_MAX_BYTES, PROPOSAL_IMAGE_TYPES } from "../../constants"
import { useProposalTemplateEditor } from "../../hooks/useProposalTemplateEditor"
import type { ProposalTemplateDto, ProposalTemplateListDto } from "../../types"
import { TemplatePreview } from "./TemplatePreview"
import { SourcePicker } from "@/components/ui/source-picker"
import { PROPOSAL_SOURCE_OPTIONS, variableToken } from "../../variable-sources"
import type { ProposalCategoryDto } from "../../types"
import { insertAtCursor } from "../../utils/insert-at-cursor"
import { Field } from "@/components/crm/field"

const ALL_BRANCHES = "todas"

interface ProposalTemplateEditorProps {
    template: ProposalTemplateDto | null
    list: ProposalTemplateListDto | undefined
    onSaved: (saved: ProposalTemplateDto) => void
    onDeleted: () => void
    /** Avisa o pai se há alterações não salvas (trocar de modelo pede confirmação). */
    onDirtyChange: (dirty: boolean) => void
    categories: ProposalCategoryDto[]
    /** Categoria de um modelo novo (a do filtro atual ou a primeira). */
    defaultCategory: string
}

/**
 * Editor do modelo de proposta com prévia ao vivo sobre uma cotação de exemplo (TEL-006). As
 * variáveis do texto entram pelo `SourcePicker` (variação reduzida), na posição do cursor.
 */
export function ProposalTemplateEditor({ template, list, onSaved, onDeleted, onDirtyChange, categories, defaultCategory }: ProposalTemplateEditorProps) {
    const editor = useProposalTemplateEditor(template, list, onSaved, defaultCategory)
    const { form, editable } = editor
    const textRef = useRef<HTMLTextAreaElement | null>(null)
    const [deleting, setDeleting] = useState(false)
    const errors = form.formState.errors
    const values = form.watch()
    const texto = form.register("texto")
    const dirty = editor.dirty
    useEffect(() => {
        onDirtyChange(dirty)
    }, [dirty, onDirtyChange])

    const insert = (token: string) => {
        const field = textRef.current
        const next = insertAtCursor(values.texto ?? "", token, field?.selectionStart ?? null, field?.selectionEnd ?? null)
        form.setValue("texto", next.text, { shouldValidate: true, shouldDirty: true })
        requestAnimationFrame(() => {
            field?.focus()
            field?.setSelectionRange(next.cursor, next.cursor)
        })
    }
    const branchOptions = list?.filiaisEditaveis ?? []

    return (
        <form onSubmit={editor.submit} className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]" aria-label="Modelo de proposta" noValidate>
            <fieldset disabled={!editable || editor.save.isPending} className="space-y-4">
                {!editable && (
                    <Alert variant="info" className="py-2.5">
                        <Lock className="h-4 w-4" aria-hidden />
                        <AlertDescription className="text-xs">Somente leitura: este modelo é de uma filial fora do seu poder de edição.</AlertDescription>
                    </Alert>
                )}
                <div className={FORM_GRID}>
                    <Field id="modelo-nome" label="Nome" error={errors.nome?.message}>
                        <Input id="modelo-nome" maxLength={80} aria-invalid={Boolean(errors.nome)} {...form.register("nome")} />
                    </Field>
                    <div className="space-y-1.5">
                        <Label htmlFor="modelo-filial">Filial</Label>
                        <Select value={values.filialId ?? ALL_BRANCHES} onValueChange={(value) => form.setValue("filialId", value === ALL_BRANCHES ? null : value, { shouldValidate: true, shouldDirty: true })}>
                            <SelectTrigger id="modelo-filial" className="w-full">
                                <SelectValue placeholder="Escolha a filial" />
                            </SelectTrigger>
                            <SelectContent>
                                {!editable && template && <SelectItem value={template.filialId ?? ALL_BRANCHES}>{template.filialNome ?? "Todas as filiais"}</SelectItem>}
                                {editable &&
                                    branchOptions.map((branch) => (
                                        <SelectItem key={branch.id ?? ALL_BRANCHES} value={branch.id ?? ALL_BRANCHES}>
                                            {branch.nome}
                                        </SelectItem>
                                    ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <Field id="modelo-categoria" label="Categoria" error={errors.categoryId?.message}>
                        <Select value={values.categoryId || undefined} onValueChange={(value) => form.setValue("categoryId", value, { shouldValidate: true, shouldDirty: true })}>
                            <SelectTrigger id="modelo-categoria" className="w-full" aria-invalid={Boolean(errors.categoryId)}>
                                <SelectValue placeholder="Escolha a categoria" />
                            </SelectTrigger>
                            <SelectContent>
                                {categories.map((category) => (
                                    <SelectItem key={category.id} value={category.id}>
                                        {category.nome}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </Field>
                </div>
                <div className="space-y-1.5">
                    <Label>Imagem do topo</Label>
                    <ImageDropzone
                        imageUrl={template?.imagemUrl ?? null}
                        pendingFile={editor.image}
                        onSelect={editor.setImage}
                        onRemove={() => (editor.image ? editor.setImage(null) : template && editor.removeImage.mutate(template.id))}
                        accept={PROPOSAL_IMAGE_TYPES}
                        maxBytes={PROPOSAL_IMAGE_MAX_BYTES}
                        hint="PNG ou JPG até 2 MB · aparece no canto superior esquerdo, com a proporção original"
                        rejectMessage="Envie uma imagem PNG ou JPG de até 2 MB."
                        label="Imagem do topo da proposta"
                        uploading={editor.save.isPending || editor.removeImage.isPending}
                        disabled={!editable}
                    />
                </div>
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="modelo-texto">Texto</Label>
                        <SourcePicker
                            variant="reduzida"
                            options={PROPOSAL_SOURCE_OPTIONS}
                            label="Variável do texto"
                            addLabel="Inserir variável"
                            disabled={!editable}
                            onPick={(pick) => {
                                const token = variableToken(pick)
                                if (token) insert(token)
                            }}
                        />
                    </div>
                    <Textarea
                        id="modelo-texto"
                        rows={14}
                        maxLength={5000}
                        aria-invalid={Boolean(errors.texto)}
                        {...texto}
                        ref={(node) => {
                            texto.ref(node)
                            textRef.current = node
                        }}
                    />
                    <div className="flex justify-between gap-2 text-xs">
                        <span className="text-destructive">{errors.texto?.message}</span>
                        <span className="text-muted-foreground">{(values.texto ?? "").length}/5000</span>
                    </div>
                </div>
                {editable && (
                    <div className="flex flex-wrap justify-end gap-2">
                        {template && (
                            <Button type="button" variant="ghost" className="mr-auto text-destructive hover:text-destructive" onClick={() => setDeleting(true)}>
                                <Trash2 className="mr-2 h-4 w-4" aria-hidden /> Excluir modelo
                            </Button>
                        )}
                        <Button type="submit" disabled={editor.save.isPending || !editor.dirty}>
                            {editor.save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Save className="mr-2 h-4 w-4" aria-hidden />}
                            Salvar modelo
                        </Button>
                    </div>
                )}
            </fieldset>
            <TemplatePreview values={values} imageFile={editor.image} imageUrl={template?.imagemUrl ?? null} titulo={categories.find((category) => category.id === values.categoryId)?.titulo} />
            <ConfirmDialog
                open={deleting}
                onOpenChange={setDeleting}
                title={`Excluir o modelo "${template?.nome ?? ""}"?`}
                description="Propostas já geradas com ele não mudam."
                confirmLabel="Excluir modelo"
                variant="destructive"
                pending={editor.remove.isPending}
                onConfirm={() => {
                    if (!template) return
                    editor.remove.mutate(template, { onSuccess: onDeleted, onSettled: () => setDeleting(false) })
                }}
            />
        </form>
    )
}
