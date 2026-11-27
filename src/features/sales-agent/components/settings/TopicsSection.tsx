"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Plus, Trash2 } from "lucide-react"
import { Controller, useFieldArray } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/ui/button"
import { IconAction } from "@/components/crm/icon-action"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { FORM_GRID } from "@/components/crm/form-grid"
import { listItem } from "@/components/motion/presets"
import { MAX_FORBIDDEN_TOPICS, NO_PROGRESS_MAX, NO_PROGRESS_MIN } from "../../constants"
import { topicsSchema, type TopicsSettings } from "../../schemas"
import { SectionShell, SwitchRow } from "./SectionShell"
import { Field, FieldMessage } from "@/components/crm/field"
import { TriggerSettings } from "./TriggerSettings"
import { RobotSettings } from "./RobotSettings"
import { useSectionForm } from "./useSectionForm"

const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/** Aba Assuntos e passagem: o que o agente conversa, o que passa ao vendedor e os gatilhos de passagem. */
export function TopicsSection({ saved, onDirtyChange, estoque = false, robotAiAvailable = false }: { saved: TopicsSettings; onDirtyChange: (dirty: boolean) => void; estoque?: boolean; robotAiAvailable?: boolean }) {
    const { form, dirty, submit, pending, undo } = useSectionForm<TopicsSettings>("assuntos", zodResolver(topicsSchema) as never, saved, onDirtyChange)
    const { fields, append, remove } = useFieldArray({ control: form.control, name: "proibidos", keyName: "key" })
    const errors = form.formState.errors
    const noProgress = form.watch("semAvanco.ativo")
    const stopOnHuman = form.watch("pararAoResponder")
    return (
        <SectionShell title="Assuntos e passagem" description="Assuntos permitidos, assuntos que passam a conversa ao vendedor e os gatilhos de passagem." dirty={dirty} pending={pending} onUndo={undo} onSave={() => void submit()}>
            <Field id="agent-allowed" label="Assuntos permitidos" error={errors.permitidos?.message}>
                <Textarea id="agent-allowed" rows={3} maxLength={2000} placeholder="Ex.: produtos, aplicação, disponibilidade de linha, como comprar." {...form.register("permitidos")} />
            </Field>

            <div className="space-y-2">
                <p className="text-sm font-medium">Assuntos proibidos (passam ao vendedor)</p>
                <ul className="space-y-2" aria-label="Assuntos proibidos">
                    <AnimatePresence initial={false}>
                        {fields.map((field, index) => (
                            <motion.li key={field.key} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-start gap-2 rounded-md border p-3">
                                <div className={`${FORM_GRID} flex-1`}>
                                    <div className="space-y-1">
                                        <Input aria-invalid={Boolean(errors.proibidos?.[index]?.nome?.message)} aria-label="Nome do assunto" placeholder="Ex.: Garantia" {...form.register(`proibidos.${index}.nome`)} />
                                        <FieldMessage message={errors.proibidos?.[index]?.nome?.message} />
                                    </div>
                                    <Input aria-label="Descrição do assunto" placeholder="Opcional: quando vale" {...form.register(`proibidos.${index}.descricao`)} />
                                </div>
                                <IconAction icon={Trash2} label="Remover assunto" tone="danger" onClick={() => remove(index)} />
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
                <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={fields.length >= MAX_FORBIDDEN_TOPICS} onClick={() => append({ id: newId(), nome: "", descricao: "" })}>
                    <Plus className="h-4 w-4" aria-hidden /> Adicionar assunto
                </Button>
            </div>

            <TriggerSettings form={form} estoque={estoque} />

            <SwitchRow
                id="agent-unhappy"
                label="Cliente insatisfeito"
                description="Cliente irritado ou insatisfeito passa ao vendedor."
                control={<Controller control={form.control} name="insatisfeito" render={({ field }) => <Switch id="agent-unhappy" checked={field.value} onCheckedChange={field.onChange} />} />}
            />
            <SwitchRow
                id="agent-no-progress"
                label="Sem avanço"
                description="Passa ao vendedor depois de N mensagens do cliente sem nenhuma informação obrigatória nova."
                control={<Controller control={form.control} name="semAvanco.ativo" render={({ field }) => <Switch id="agent-no-progress" checked={field.value} onCheckedChange={field.onChange} />} />}
            />
            <AnimatePresence initial={false}>
                {noProgress && (
                    <motion.div key="n" {...reveal} className="space-y-1.5 overflow-hidden">
                        <Label htmlFor="agent-no-progress-n">Mensagens sem avanço ({NO_PROGRESS_MIN} a {NO_PROGRESS_MAX})</Label>
                        <Input aria-invalid={Boolean(errors.semAvanco?.mensagens?.message)} id="agent-no-progress-n" type="number" {...form.register("semAvanco.mensagens", { valueAsNumber: true })} />
                        <FieldMessage message={errors.semAvanco?.mensagens?.message} />
                    </motion.div>
                )}
            </AnimatePresence>
            <SwitchRow
                id="agent-stop-on-human"
                label="Parar de responder quando uma pessoa responder"
                description="O agente para assim que alguém responde pelo Atendimento ou pelo celular, e a conversa vai ao vendedor do cliente ou, se o contato não for identificado, ao Bolsão. Vale para a Meta e para o WhatsApp Web. Na Meta, a resposta pelo celular só é percebida em números em coexistência."
                control={<Controller control={form.control} name="pararAoResponder" render={({ field }) => <Switch id="agent-stop-on-human" checked={field.value} onCheckedChange={field.onChange} />} />}
            />
            <AnimatePresence initial={false}>
                {stopOnHuman && (
                    <motion.p key="stop-on-human" {...reveal} className="overflow-hidden text-xs text-muted-foreground">
                        Quando ligado, substitui a opção &quot;Quando alguém responder pelo celular&quot; das instâncias de WhatsApp Web.
                    </motion.p>
                )}
            </AnimatePresence>
            <RobotSettings form={form} aiAvailable={robotAiAvailable} />
        </SectionShell>
    )
}
