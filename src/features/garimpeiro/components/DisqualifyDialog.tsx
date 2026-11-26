"use client"

import { useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import Fuse from "fuse.js"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Ban, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { OptionTabs } from "@/components/crm/option-tabs"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { DISQUALIFY_ACTION_LABELS, REASON_TEXT_MAX } from "../constants"
import { useDisqualifyLead, useDisqualifyOptions } from "../hooks/useDisqualify"

/**
 * "Desqualificar" um lead trazido pelo Agente Garimpeiro (ZC-50): escolher um motivo ativo (busca tolerante a erro de
 * digitação) ou escrever um novo. O motivo barra empresas parecidas nas próximas execuções; a ação configurada na
 * empresa (Perdido, Mover ou Manter) é aplicada pelo servidor.
 */
export const disqualifyFormSchema = z
    .object({ modo: z.enum(["existente", "novo"]), motivoId: z.string(), texto: z.string().trim().max(REASON_TEXT_MAX, `Até ${REASON_TEXT_MAX} caracteres`) })
    .superRefine((value, ctx) => {
        if (value.modo === "existente" && !value.motivoId) ctx.addIssue({ code: "custom", path: ["motivoId"], message: "Escolha um motivo" })
        if (value.modo === "novo" && value.texto.length < 3) ctx.addIssue({ code: "custom", path: ["texto"], message: "Descreva o motivo (ao menos 3 caracteres)" })
    })
type FormValues = z.infer<typeof disqualifyFormSchema>

interface DisqualifyDialogProps {
    lead: { id: string; nome: string } | null
    onClose: () => void
}

export function DisqualifyDialog({ lead, onClose }: DisqualifyDialogProps) {
    const { isVisible, panelProps } = useDialogPresence(lead !== null)
    if (!isVisible) return null
    return (
        <Dialog open={isVisible} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-lg rounded-2xl p-0">
                <motion.div {...panelProps} className="space-y-4 p-6">
                    {lead && <DisqualifyForm key={lead.id} lead={lead} onClose={onClose} />}
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}

function DisqualifyForm({ lead, onClose }: { lead: { id: string; nome: string }; onClose: () => void }) {
    const options = useDisqualifyOptions()
    if (options.isLoading) return <div className="h-48 animate-pulse rounded-lg bg-muted" aria-label="Carregando motivos" />
    const motivos = options.data?.motivos ?? []
    // Sem motivos cadastrados, o formulário já nasce em "Novo motivo".
    return <DisqualifyFields key={motivos.length ? "com" : "sem"} lead={lead} onClose={onClose} motivos={motivos} acao={options.data?.acao ?? null} />
}

function DisqualifyFields({
    lead,
    onClose,
    motivos,
    acao,
}: {
    lead: { id: string; nome: string }
    onClose: () => void
    motivos: Array<{ id: string; texto: string }>
    acao: keyof typeof DISQUALIFY_ACTION_LABELS | null
}) {
    const disqualify = useDisqualifyLead()
    const [busca, setBusca] = useState("")
    const form = useForm<FormValues>({ resolver: zodResolver(disqualifyFormSchema), mode: "onChange", defaultValues: { modo: motivos.length ? "existente" : "novo", motivoId: "", texto: "" } })
    const modo = useWatch({ control: form.control, name: "modo" })
    const motivoId = useWatch({ control: form.control, name: "motivoId" })
    const fuse = useMemo(() => new Fuse(motivos, { keys: ["texto"], threshold: 0.4, ignoreLocation: true }), [motivos])
    const filtered = busca.trim() ? fuse.search(busca.trim()).map((result) => result.item) : motivos
    const effectiveModo = modo

    const submit = form.handleSubmit((values) => {
        const input = values.modo === "novo" ? { texto: values.texto.trim() } : { motivoId: values.motivoId }
        disqualify.mutate({ leadId: lead.id, input }, { onSuccess: onClose })
    })

    return (
        <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4" data-testid="disqualify-dialog">
            <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                    <Ban className="h-4 w-4 text-danger" aria-hidden /> Desqualificar
                </DialogTitle>
                <DialogDescription>
                    {lead.nome} não serve como cliente. O motivo ensina o Agente Garimpeiro a não trazer empresas parecidas.
                    {acao && ` Ação da empresa: ${DISQUALIFY_ACTION_LABELS[acao].replace("…", "")}.`}
                </DialogDescription>
            </DialogHeader>
            {motivos.length > 0 && (
                <OptionTabs<FormValues["modo"]>
                    aria-label="Motivo"
                    value={modo}
                    onChange={(value) => form.setValue("modo", value, { shouldValidate: true })}
                    options={[
                        { value: "existente", label: "Motivo cadastrado" },
                        { value: "novo", label: "Novo motivo" },
                    ]}
                    className="w-full"
                />
            )}
            <AnimatePresence mode="wait" initial={false}>
                {effectiveModo === "existente" ? (
                    <motion.div key="existente" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }} className="space-y-3">
                        <div className="relative">
                            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
                            <Input aria-label="Buscar motivo" placeholder="Buscar motivo" value={busca} onChange={(event) => setBusca(event.target.value)} className="w-full pl-8" />
                        </div>
                        <RadioGroup value={motivoId} onValueChange={(value) => form.setValue("motivoId", value, { shouldValidate: true })} aria-label="Motivo da desqualificação" className="max-h-64 overflow-y-auto">
                            {filtered.map((item) => (
                                <div key={item.id} className="flex items-start gap-2">
                                    <RadioGroupItem value={item.id} id={`motivo-${item.id}`} className="mt-0.5" />
                                    <Label htmlFor={`motivo-${item.id}`} className="text-sm font-normal">
                                        {item.texto}
                                    </Label>
                                </div>
                            ))}
                            {filtered.length === 0 && <p className="text-sm text-muted-foreground">Nenhum motivo encontrado. Escreva um novo motivo.</p>}
                        </RadioGroup>
                        {form.formState.errors.motivoId && <p className="text-xs text-danger">{form.formState.errors.motivoId.message}</p>}
                    </motion.div>
                ) : (
                    <motion.div key="novo" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }} className="space-y-1">
                        <Label htmlFor="disqualify-texto">Por que esta empresa não serve?</Label>
                        <Textarea id="disqualify-texto" {...form.register("texto")} maxLength={REASON_TEXT_MAX} placeholder="Ex.: Rede de franquias com compra centralizada na matriz" className="w-full" />
                        {form.formState.errors.texto && <p className="text-xs text-danger">{form.formState.errors.texto.message}</p>}
                    </motion.div>
                )}
            </AnimatePresence>
            <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="submit" variant="destructive" disabled={disqualify.isPending}>
                    Desqualificar
                </Button>
            </DialogFooter>
        </form>
    )
}
