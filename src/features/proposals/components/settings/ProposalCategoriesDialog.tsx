"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OptionTabs } from "@/components/crm/option-tabs"
import { listItem } from "@/components/motion/presets"
import { useDeleteProposalCategory, useSaveProposalCategory } from "../../hooks/useProposalCategories"
import { proposalCategorySchema, type ProposalCategoryInput } from "../../schemas"
import type { ProposalCategoryDto } from "../../types"
import { Field } from "@/components/crm/field"

const ARTICLES = [
    { value: "a", label: "a (feminino)" },
    { value: "o", label: "o (masculino)" },
] as const

const EMPTY: ProposalCategoryInput = { nome: "", titulo: "", artigo: "a" }

interface ProposalCategoriesDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    categories: ProposalCategoryDto[]
}

/**
 * Categorias dos modelos (RN-036, RN-037): criar, renomear e excluir. Nome no plural ("Orçamentos"),
 * título do documento no singular ("Orçamento") e o artigo, que define o gênero dos selos e
 * mensagens. Excluir só categoria sem modelos e nunca a última.
 */
export function ProposalCategoriesDialog({ open, onOpenChange, categories }: ProposalCategoriesDialogProps) {
    const [editing, setEditing] = useState<ProposalCategoryDto | null>(null)
    const [deleting, setDeleting] = useState<ProposalCategoryDto | null>(null)
    const save = useSaveProposalCategory()
    const remove = useDeleteProposalCategory()
    const form = useForm<ProposalCategoryInput>({ resolver: zodResolver(proposalCategorySchema), defaultValues: EMPTY, mode: "onChange" })
    const errors = form.formState.errors
    const artigo = form.watch("artigo")

    const startEdit = (category: ProposalCategoryDto | null) => {
        setEditing(category)
        form.reset(category ? { nome: category.nome, titulo: category.titulo, artigo: category.artigo } : EMPTY)
    }
    const submit = form.handleSubmit(async (input) => {
        const saved = await save.mutateAsync({ id: editing?.id ?? null, input }).catch(() => null)
        if (saved) startEdit(null)
    })

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="max-w-lg rounded-2xl">
                    <DialogHeader>
                        <DialogTitle>Categorias dos modelos</DialogTitle>
                        <DialogDescription>O título da categoria aparece no PDF, no nome do arquivo e nas mensagens.</DialogDescription>
                    </DialogHeader>
                    <ul className="max-h-60 space-y-1.5 overflow-y-auto" aria-label="Categorias">
                        <AnimatePresence initial={false}>
                            {categories.map((category) => (
                                <motion.li key={category.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate font-medium">{category.nome}</p>
                                        <p className="text-xs text-muted-foreground">
                                            Título: {category.titulo} · {category.modelos} {category.modelos === 1 ? "modelo" : "modelos"}
                                        </p>
                                    </div>
                                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={`Editar ${category.nome}`} onClick={() => startEdit(category)}>
                                        <Pencil className="h-4 w-4" aria-hidden />
                                    </Button>
                                    <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        className="h-8 w-8"
                                        aria-label={`Excluir ${category.nome}`}
                                        disabled={category.modelos > 0 || categories.length <= 1}
                                        title={category.modelos > 0 ? "Mova os modelos para outra categoria antes de excluir." : categories.length <= 1 ? "A empresa precisa de ao menos uma categoria." : undefined}
                                        onClick={() => setDeleting(category)}
                                    >
                                        <Trash2 className="h-4 w-4 text-destructive" aria-hidden />
                                    </Button>
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                    <form onSubmit={submit} className="space-y-3 rounded-lg border bg-muted/30 p-3" aria-label={editing ? "Editar categoria" : "Nova categoria"} noValidate>
                        <p className="text-sm font-semibold">{editing ? `Editar "${editing.nome}"` : "Nova categoria"}</p>
                        <div className={FORM_GRID}>
                            <Field id="categoria-nome" label="Nome (plural)" error={errors.nome?.message}>
                                <Input id="categoria-nome" placeholder="Ex.: Orçamentos" maxLength={40} aria-invalid={Boolean(errors.nome)} {...form.register("nome")} />
                            </Field>
                            <Field id="categoria-titulo" label="Título do documento" error={errors.titulo?.message}>
                                <Input id="categoria-titulo" placeholder="Ex.: Orçamento" maxLength={40} aria-invalid={Boolean(errors.titulo)} {...form.register("titulo")} />
                            </Field>
                        </div>
                        <div className="space-y-1.5">
                            <Label id="categoria-artigo">Artigo</Label>
                            <OptionTabs options={ARTICLES} value={artigo} onChange={(value) => form.setValue("artigo", value, { shouldDirty: true, shouldValidate: true })} aria-labelledby="categoria-artigo" />
                        </div>
                        <div className="flex justify-end gap-2">
                            {editing && (
                                <Button type="button" variant="ghost" onClick={() => startEdit(null)}>
                                    Cancelar edição
                                </Button>
                            )}
                            <Button type="submit" disabled={save.isPending}>
                                {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : !editing && <Plus className="mr-2 h-4 w-4" aria-hidden />}
                                {editing ? "Salvar categoria" : "Criar categoria"}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>
            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(next) => !next && setDeleting(null)}
                title={`Excluir a categoria "${deleting?.nome ?? ""}"?`}
                description="Propostas já geradas mantêm a categoria com que foram emitidas."
                confirmLabel="Excluir categoria"
                variant="destructive"
                pending={remove.isPending}
                onConfirm={() => {
                    if (deleting) remove.mutate(deleting, { onSettled: () => setDeleting(null) })
                }}
            />
        </>
    )
}
