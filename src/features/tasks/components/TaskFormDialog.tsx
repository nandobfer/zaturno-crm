"use client"

import { useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/crm/date-picker"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { ToggleCard } from "@/components/crm/toggle-card"
import { fadeUp } from "@/components/motion/presets"
import { brasiliaDay } from "@/features/offers/constants"
import { ClientField, type PickedClient } from "@/features/agenda/components/ClientField"
import { ResponsibleField } from "@/features/agenda/components/ResponsibleField"
import { useAgendaAccess } from "@/features/agenda/hooks/useAgendaAccess"
import { parseISO } from "date-fns"
import { useCreateTask } from "../hooks/useTaskMutations"
import { taskInputSchema, type TaskData, type TaskInput } from "../schemas"

export interface TaskPrefill {
    client?: PickedClient
    /** Lead em andamento do cliente (oferece ligar a tarefa a ele). */
    leadId?: string | null
    /** Próximo passo da visita (issue #51): título e prazo sugeridos. */
    titulo?: string
    prazo?: string
}

interface TaskFormDialogProps {
    /** `null` fecha. */
    prefill: TaskPrefill | null
    onOpenChange: (open: boolean) => void
}

/** Nova tarefa: título, cliente, prazo e (para quem vê a equipe) responsável; opcionalmente ligada ao lead. */
export function TaskFormDialog({ prefill, onOpenChange }: TaskFormDialogProps) {
    return (
        <Dialog open={prefill !== null} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">{prefill && <TaskForm prefill={prefill} onClose={() => onOpenChange(false)} />}</DialogContent>
        </Dialog>
    )
}

function TaskForm({ prefill, onClose }: { prefill: TaskPrefill; onClose: () => void }) {
    const { canSeeTeam } = useAgendaAccess()
    const create = useCreateTask()
    const today = brasiliaDay(new Date())
    const [client, setClient] = useState<PickedClient | null>(prefill.client ?? null)
    const form = useForm<TaskInput, unknown, TaskData>({
        resolver: zodResolver(taskInputSchema),
        defaultValues: { titulo: prefill.titulo ?? "", clientId: prefill.client?.id ?? "", prazo: prefill.prazo && prefill.prazo >= today ? prefill.prazo : today, responsavelId: null, leadId: prefill.leadId ?? null },
        mode: "onChange",
    })
    const errors = form.formState.errors
    const leadId = useWatch({ control: form.control, name: "leadId" })
    const submit = form.handleSubmit(async (data) => {
        const saved = await create.mutateAsync(data).catch(() => null)
        if (saved) onClose()
    })

    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <DialogHeader>
                <DialogTitle>Nova tarefa</DialogTitle>
                <DialogDescription>Registre o próximo passo combinado com o cliente.</DialogDescription>
            </DialogHeader>
            <Field labelClassName="text-xs font-semibold" id="tarefa-titulo" label="Título" error={errors.titulo?.message}>
                <Input id="tarefa-titulo" autoComplete="off" placeholder="Ex.: Enviar a cotação revisada" {...form.register("titulo")} />
            </Field>
            <Field labelClassName="text-xs font-semibold" id="tarefa-cliente" label="Cliente" error={errors.clientId?.message}>
                <ClientField
                    value={client}
                    locked={Boolean(prefill.client)}
                    invalid={Boolean(errors.clientId)}
                    onChange={(next) => {
                        setClient(next)
                        form.setValue("clientId", next?.id ?? "", { shouldValidate: true })
                        form.setValue("leadId", null)
                    }}
                />
            </Field>
            <div className={FORM_GRID}>
                <Field labelClassName="text-xs font-semibold" id="tarefa-prazo" label="Prazo" error={errors.prazo?.message}>
                    <Controller control={form.control} name="prazo" render={({ field }) => <DatePicker id="tarefa-prazo" value={field.value} onChange={field.onChange} fromDate={parseISO(today)} disabled={{ before: parseISO(today) }} />} />
                </Field>
                {canSeeTeam && (
                    <Field labelClassName="text-xs font-semibold" id="tarefa-responsavel" label="Responsável" error={errors.responsavelId?.message}>
                        <Controller control={form.control} name="responsavelId" render={({ field }) => <ResponsibleField id="tarefa-responsavel" value={field.value ?? null} onChange={field.onChange} invalid={Boolean(errors.responsavelId)} />} />
                    </Field>
                )}
            </div>
            <AnimatePresence initial={false}>
                {prefill.leadId && client?.id === prefill.client?.id && (
                    <motion.div key="lead" variants={fadeUp} initial="hidden" animate="visible" exit="exit">
                        <ToggleCard
                            id="tarefa-lead"
                            checked={Boolean(leadId)}
                            onCheckedChange={(checked) => form.setValue("leadId", checked ? (prefill.leadId ?? null) : null)}
                            label="Ligar ao lead em andamento"
                            description="A tarefa fica associada ao lead do cliente no Funil."
                            onLabel="Ligada"
                            offLabel="Não ligada"
                        />
                    </motion.div>
                )}
            </AnimatePresence>
            <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="submit" disabled={create.isPending}>
                    {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    Criar tarefa
                </Button>
            </DialogFooter>
        </form>
    )
}
