"use client"

import { useEffect } from "react"
import { Controller, useFieldArray, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { BookOpen, Loader2, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { IconAction } from "@/components/crm/icon-action"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { listItem } from "@/components/motion/presets"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { toast } from "sonner"
import { MAX_DIFFERENTIALS, MAX_FAQ } from "../../constants"
import { cardInputSchema, type CardInput } from "../../schemas"
import type { KnowledgeCardDto } from "../../types"
import { useSaveKnowledgeCard } from "../../hooks/useSalesAgent"
import { SwitchRow } from "./SectionShell"
import { Field, FieldMessage } from "@/components/crm/field"

const NONE = "__nenhuma__"

/** Ficha de uma família: para que serve, quando indicar, diferenciais, perguntas e família superior. */
export function KnowledgeCardDialog({ card, families, onClose, onDelete }: { card: KnowledgeCardDto | null; families: string[]; onClose: () => void; onDelete?: (card: KnowledgeCardDto) => void }) {
    const open = card !== null
    const { isVisible, panelProps } = useDialogPresence(open)
    const save = useSaveKnowledgeCard()
    const form = useForm<CardInput>({ resolver: zodResolver(cardInputSchema) as never, mode: "onChange" })
    const faq = useFieldArray({ control: form.control, name: "faq", keyName: "key" })
    const diferenciais = form.watch("diferenciais") ?? []
    const errors = form.formState.errors

    useEffect(() => {
        if (card) form.reset({ paraQueServe: card.paraQueServe, quandoIndicar: card.quandoIndicar, quandoNaoIndicar: card.quandoNaoIndicar, diferenciais: card.diferenciais, faq: card.faq, familiaSuperior: card.familiaSuperior, ativa: card.ativa })
    }, [card, form])

    const submit = form.handleSubmit(async (values) => {
        if (!card) return
        try {
            await save.mutateAsync({ familia: card.familia, input: values })
            onClose()
        } catch (error) {
            if (apiErrorCode(error) === "FAMILY_CYCLE") form.setError("familiaSuperior", { message: apiErrorMessage(error) })
            else toast.error(apiErrorMessage(error, "Não foi possível salvar a ficha."))
        }
    })

    if (!isVisible) return null
    return (
        <Dialog open={isVisible} onOpenChange={(next) => !next && onClose()}>
            <DialogContent className="flex max-h-[90vh] max-w-2xl flex-col overflow-hidden p-0">
                <motion.div {...panelProps} className="flex min-h-0 flex-col">
                    <DialogHeader className="border-b px-6 py-4">
                        <DialogTitle className="flex items-center gap-2">
                            <BookOpen className="h-5 w-5 text-primary" aria-hidden /> Ficha de {card?.familia}
                        </DialogTitle>
                        <DialogDescription>O agente só afirma o que está aqui e nos atributos dos produtos.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
                        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
                            <Field id="card-purpose" label="Para que serve" error={errors.paraQueServe?.message}>
                                <Textarea id="card-purpose" rows={3} {...form.register("paraQueServe")} />
                            </Field>
                            <div className="space-y-1.5">
                                <Label htmlFor="card-when">Quando indicar</Label>
                                <Textarea id="card-when" rows={2} {...form.register("quandoIndicar")} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="card-when-not">Quando não indicar</Label>
                                <Textarea id="card-when-not" rows={2} {...form.register("quandoNaoIndicar")} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="card-diffs">Diferenciais (um por linha, até {MAX_DIFFERENTIALS})</Label>
                                <Textarea
                                    aria-invalid={Boolean(errors.diferenciais?.message ?? errors.diferenciais?.root?.message)}
                                    id="card-diffs"
                                    rows={3}
                                    value={diferenciais.join("\n")}
                                    onChange={(event) => form.setValue("diferenciais", event.target.value.split("\n").map((line) => line.trimStart()).filter((line, index, all) => line !== "" || index === all.length - 1).slice(0, MAX_DIFFERENTIALS), { shouldDirty: true, shouldValidate: true })}
                                />
                                <FieldMessage message={errors.diferenciais?.message ?? errors.diferenciais?.root?.message} />
                            </div>
                            <div className="space-y-2">
                                <p className="text-sm font-medium">Perguntas frequentes</p>
                                <ul className="space-y-2">
                                    <AnimatePresence initial={false}>
                                        {faq.fields.map((field, index) => (
                                            <motion.li key={field.key} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-start gap-2 rounded-md border p-2">
                                                <div className="flex-1 space-y-1.5">
                                                    <Input aria-label="Pergunta" placeholder="Pergunta" {...form.register(`faq.${index}.pergunta`)} />
                                                    <Textarea aria-label="Resposta" rows={2} placeholder="Resposta" {...form.register(`faq.${index}.resposta`)} />
                                                </div>
                                                <IconAction icon={Trash2} label="Remover pergunta" tone="danger" onClick={() => faq.remove(index)} />
                                            </motion.li>
                                        ))}
                                    </AnimatePresence>
                                </ul>
                                <Button type="button" size="sm" variant="outline" className="gap-1.5" disabled={faq.fields.length >= MAX_FAQ} onClick={() => faq.append({ pergunta: "", resposta: "" })}>
                                    <Plus className="h-4 w-4" aria-hidden /> Adicionar pergunta
                                </Button>
                            </div>
                            <div className="space-y-1.5">
                                <Label>Família superior</Label>
                                <Controller
                                    control={form.control}
                                    name="familiaSuperior"
                                    render={({ field }) => (
                                        <Select value={field.value ?? NONE} onValueChange={(value) => field.onChange(value === NONE ? null : value)}>
                                            <SelectTrigger aria-invalid={Boolean(errors.familiaSuperior?.message)} aria-label="Família superior">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value={NONE}>Nenhuma</SelectItem>
                                                {families.filter((family) => family !== card?.familia).map((family) => (
                                                    <SelectItem key={family} value={family}>
                                                        {family}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    )}
                                />
                                <FieldMessage message={errors.familiaSuperior?.message} />
                            </div>
                            <SwitchRow id="card-active" label="Ficha ativa" description="Só fichas ativas vão ao agente." control={<Controller control={form.control} name="ativa" render={({ field }) => <Switch id="card-active" checked={field.value} onCheckedChange={field.onChange} />} />} />
                        </div>
                        <DialogFooter className="gap-2 border-t px-6 py-4">
                            {card?.id && onDelete && (
                                <Button type="button" variant="ghost" className="mr-auto gap-1.5 text-destructive hover:text-destructive" onClick={() => onDelete(card)} disabled={save.isPending}>
                                    <Trash2 className="h-4 w-4" aria-hidden /> Excluir ficha
                                </Button>
                            )}
                            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={save.isPending}>
                                {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                                Salvar ficha
                            </Button>
                        </DialogFooter>
                    </form>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
