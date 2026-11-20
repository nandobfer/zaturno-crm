"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useDropzone } from "react-dropzone"
import { AnimatePresence, motion } from "framer-motion"
import { FileUp, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Field, FieldMessage } from "@/components/crm/field"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { KNOWLEDGE_ACCEPT, KNOWLEDGE_DESCRIPTION_MAX, KNOWLEDGE_NAME_MAX } from "../../../knowledge/constants"
import { knowledgeDocumentFormSchema, type KnowledgeDocumentForm } from "../../../knowledge/schemas"
import type { KnowledgeDocumentDto } from "../../../knowledge/types"
import { fileProblem } from "../../../knowledge/utils"
import { useUploadKnowledgeDocument } from "../../../hooks/useKnowledgeBase"
import { formatBytes } from "@/features/storage/usage"

/**
 * "Adicionar documento" (arquivo, nome e descrição) ou "Substituir arquivo" de um documento
 * (`replacing`, só o arquivo). O arquivo vai direto do navegador ao storage, com o progresso.
 */
export function AddDocumentDialog({ open, replacing, onClose }: { open: boolean; replacing: KnowledgeDocumentDto | null; onClose: () => void }) {
    const { isVisible, panelProps } = useDialogPresence(open)
    const upload = useUploadKnowledgeDocument()
    const [file, setFile] = useState<File | null>(null)
    const [fileError, setFileError] = useState<string | null>(null)
    const form = useForm<KnowledgeDocumentForm>({ resolver: zodResolver(knowledgeDocumentFormSchema) as never, mode: "onChange", defaultValues: { nome: "", descricao: "" } })
    const errors = form.formState.errors

    // Fechar limpa o formulário: a próxima abertura começa vazia.
    const close = () => {
        form.reset({ nome: "", descricao: "" })
        setFile(null)
        setFileError(null)
        onClose()
    }

    const pick = (next: File) => {
        const problem = fileProblem(next)
        setFileError(problem)
        setFile(problem ? null : next)
        if (!problem && !replacing && !form.getValues("nome")) form.setValue("nome", next.name.replace(/\.[^.]+$/, "").slice(0, KNOWLEDGE_NAME_MAX), { shouldValidate: true, shouldDirty: true })
    }
    const { getRootProps, getInputProps, isDragActive } = useDropzone({ multiple: false, accept: KNOWLEDGE_ACCEPT, disabled: upload.isPending, onDropAccepted: ([next]) => next && pick(next), onDropRejected: ([rejected]) => rejected && pick(rejected.file) })

    const submit = form.handleSubmit(async (values) => {
        if (!file) {
            setFileError("Escolha o arquivo")
            return
        }
        try {
            await upload.mutateAsync(replacing ? { file, documentId: replacing.id } : { file, nome: values.nome, descricao: values.descricao })
            close()
        } catch (error) {
            const code = apiErrorCode(error)
            if (code === "KNOWLEDGE_NAME_TAKEN") form.setError("nome", { message: apiErrorMessage(error) })
            else if (code === "KNOWLEDGE_FORMAT" || code === "KNOWLEDGE_TOO_LARGE" || code === "KNOWLEDGE_EMPTY") setFileError(apiErrorMessage(error))
            else toast.error(apiErrorMessage(error, "Não foi possível enviar o documento."))
        }
    })

    if (!isVisible) return null
    return (
        <Dialog open={isVisible} onOpenChange={(next) => !next && !upload.isPending && close()}>
            <DialogContent className="max-w-lg p-0">
                <motion.div {...panelProps}>
                    <DialogHeader className="border-b px-6 py-4">
                        <DialogTitle>{replacing ? `Substituir arquivo de ${replacing.nome}` : "Adicionar documento"}</DialogTitle>
                        <DialogDescription>{replacing ? "A IA lê o arquivo novo e gera novas sugestões. As já aceitas ou recusadas não voltam." : "PDF, imagem (JPG/PNG), Word (.docx), texto (.txt) ou planilha (.xlsx/.csv), até 50 MB."}</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={submit} className="space-y-4 px-6 py-4" noValidate>
                        <div className="space-y-1.5">
                            <div
                                {...getRootProps()}
                                aria-invalid={Boolean(fileError)}
                                className={cn(
                                    "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/30 px-4 py-6 text-center text-xs text-muted-foreground transition-colors hover:bg-muted/50",
                                    isDragActive && "border-primary bg-primary/5",
                                    fileError && "border-destructive",
                                )}
                            >
                                <input {...getInputProps()} aria-label="Arquivo" />
                                <FileUp className="h-6 w-6" aria-hidden />
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.span key={file?.name ?? "vazio"} initial={{ opacity: 0, y: 2 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -2 }} transition={{ duration: 0.15 }}>
                                        {file ? `${file.name} · ${formatBytes(file.size)}` : "Arraste o arquivo aqui ou clique para escolher"}
                                    </motion.span>
                                </AnimatePresence>
                            </div>
                            <FieldMessage message={fileError ?? undefined} />
                        </div>
                        {!replacing && (
                            <>
                                <Field id="knowledge-name" label="Nome" error={errors.nome?.message} hint={`Até ${KNOWLEDGE_NAME_MAX} caracteres. Ex.: Folheteria Michelin`}>
                                    <Input id="knowledge-name" maxLength={KNOWLEDGE_NAME_MAX} {...form.register("nome")} />
                                </Field>
                                <Field id="knowledge-description" label="Descrição (opcional)" error={errors.descricao?.message} hint="Sobre o que é o documento.">
                                    <Textarea id="knowledge-description" rows={2} maxLength={KNOWLEDGE_DESCRIPTION_MAX} {...form.register("descricao")} />
                                </Field>
                            </>
                        )}
                        <AnimatePresence initial={false}>
                            {upload.progress !== null && (
                                <motion.div key="progress" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="space-y-1">
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={upload.progress} aria-label="Envio do arquivo">
                                        <motion.div className="h-full bg-primary" animate={{ width: `${upload.progress}%` }} transition={{ duration: 0.2 }} />
                                    </div>
                                    <p className="text-xs text-muted-foreground">Enviando… {upload.progress}%</p>
                                </motion.div>
                            )}
                        </AnimatePresence>
                        <DialogFooter className="gap-2 pt-2">
                            <Button type="button" variant="outline" onClick={close} disabled={upload.isPending}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={upload.isPending}>
                                {upload.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                                {replacing ? "Substituir arquivo" : "Enviar documento"}
                            </Button>
                        </DialogFooter>
                    </form>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
