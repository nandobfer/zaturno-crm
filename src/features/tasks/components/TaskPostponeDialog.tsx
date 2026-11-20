"use client"

import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { parseISO } from "date-fns"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/crm/date-picker"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field } from "@/components/crm/field"
import { brasiliaDay } from "@/features/offers/constants"
import { fullDay } from "@/features/agenda/utils/format"
import { taskPostponeSchema, type TaskPostponeData } from "../schemas"
import type { TaskDto } from "../types"

interface TaskPostponeDialogProps {
    task: TaskDto | null
    onOpenChange: (open: boolean) => void
    onConfirm: (task: TaskDto, data: TaskPostponeData) => void
}

/** Adiar: escolhe o novo prazo (a partir de hoje). */
export function TaskPostponeDialog({ task, onOpenChange, onConfirm }: TaskPostponeDialogProps) {
    return (
        <Dialog open={task !== null} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">{task && <PostponeForm key={task.id} task={task} onConfirm={onConfirm} onClose={() => onOpenChange(false)} />}</DialogContent>
        </Dialog>
    )
}

function PostponeForm({ task, onConfirm, onClose }: { task: TaskDto; onConfirm: TaskPostponeDialogProps["onConfirm"]; onClose: () => void }) {
    const today = brasiliaDay(new Date())
    const form = useForm<TaskPostponeData>({ resolver: zodResolver(taskPostponeSchema), defaultValues: { prazo: task.prazo < today ? today : task.prazo }, mode: "onChange" })
    const submit = form.handleSubmit((data) => {
        if (data.prazo === task.prazo) {
            form.setError("prazo", { message: "Escolha um prazo diferente do atual." })
            return
        }
        onConfirm(task, data)
        onClose()
    })
    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <DialogHeader>
                <DialogTitle>Adiar tarefa</DialogTitle>
                <DialogDescription>
                    {task.titulo} · prazo atual {fullDay(task.prazo)}
                </DialogDescription>
            </DialogHeader>
            <Field labelClassName="text-xs font-semibold" id="tarefa-novo-prazo" label="Novo prazo" error={form.formState.errors.prazo?.message}>
                <Controller control={form.control} name="prazo" render={({ field }) => <DatePicker id="tarefa-novo-prazo" value={field.value} onChange={field.onChange} fromDate={parseISO(today)} disabled={{ before: parseISO(today) }} />} />
            </Field>
            <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                    Voltar
                </Button>
                <Button type="submit">Adiar</Button>
            </DialogFooter>
        </form>
    )
}
