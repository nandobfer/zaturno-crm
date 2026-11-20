"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field } from "@/components/crm/field"
import { Textarea } from "@/components/ui/textarea"
import { taskCancelSchema, type TaskCancelData } from "../schemas"
import type { TaskDto } from "../types"

interface TaskCancelDialogProps {
    task: TaskDto | null
    onOpenChange: (open: boolean) => void
    onConfirm: (task: TaskDto, data: TaskCancelData) => void
}

/** Cancelar EXIGE motivo; confirmação explícita. */
export function TaskCancelDialog({ task, onOpenChange, onConfirm }: TaskCancelDialogProps) {
    return (
        <Dialog open={task !== null} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">{task && <CancelForm key={task.id} task={task} onConfirm={onConfirm} onClose={() => onOpenChange(false)} />}</DialogContent>
        </Dialog>
    )
}

function CancelForm({ task, onConfirm, onClose }: { task: TaskDto; onConfirm: TaskCancelDialogProps["onConfirm"]; onClose: () => void }) {
    const form = useForm<TaskCancelData>({ resolver: zodResolver(taskCancelSchema), defaultValues: { motivo: "" }, mode: "onChange" })
    const submit = form.handleSubmit((data) => {
        onConfirm(task, data)
        onClose()
    })
    return (
        <form onSubmit={submit} className="space-y-4" noValidate>
            <DialogHeader>
                <DialogTitle>Cancelar tarefa</DialogTitle>
                <DialogDescription>{task.titulo} sai das tarefas pendentes. O motivo fica no histórico.</DialogDescription>
            </DialogHeader>
            <Field labelClassName="text-xs font-semibold" id="tarefa-motivo" label="Motivo" error={form.formState.errors.motivo?.message}>
                <Textarea id="tarefa-motivo" maxLength={300} placeholder="Ex.: o cliente desistiu da compra" {...form.register("motivo")} />
            </Field>
            <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                    Voltar
                </Button>
                <Button type="submit" variant="destructive">
                    Cancelar tarefa
                </Button>
            </DialogFooter>
        </form>
    )
}
