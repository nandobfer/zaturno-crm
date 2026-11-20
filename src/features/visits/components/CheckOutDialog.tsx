"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCreateAppointment } from "@/features/agenda/hooks/useAppointmentMutations"
import { AppointmentFormDialog, type AppointmentDialogState } from "@/features/agenda/components/AppointmentFormDialog"
import { TaskFormDialog, type TaskPrefill } from "@/features/tasks/components/TaskFormDialog"
import { useCreateTask } from "@/features/tasks/hooks/useTaskMutations"
import type { CheckOutResult } from "../hooks/useVisitActions"
import type { NextStepSuggestion as Suggestion } from "../utils/next-step"
import { CheckOutForm, type CheckOutTarget } from "./CheckOutForm"
import { NextStepSuggestion } from "./NextStepSuggestion"

const step = { initial: { opacity: 0, x: 16 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -16 }, transition: { duration: 0.2 } }

/**
 * Check-out (issue #51) em duas etapas animadas: o formulário e, depois, o próximo passo sugerido (confirmar,
 * ajustar no formulário da Agenda/Tarefas ou descartar). Venda não sugere nada e fecha direto.
 */
export function CheckOutDialog({ target, onOpenChange }: { target: CheckOutTarget | null; onOpenChange: (open: boolean) => void }) {
    const { can } = usePermissions()
    const [suggestion, setSuggestion] = useState<{ value: Suggestion; target: CheckOutTarget } | null>(null)
    const [appointment, setAppointment] = useState<AppointmentDialogState>(null)
    const [task, setTask] = useState<TaskPrefill | null>(null)
    const createAppointment = useCreateAppointment()
    const createTask = useCreateTask()
    const open = target !== null || suggestion !== null
    const current = suggestion?.target ?? target

    const close = () => {
        setSuggestion(null)
        onOpenChange(false)
    }
    const done = (result: CheckOutResult) => {
        if (result.proximoPasso && target) setSuggestion({ value: result.proximoPasso, target })
        else close()
    }
    const client = current ? { id: current.clientId, nome: current.clientNome } : null

    const confirm = async () => {
        if (!suggestion || !client) return
        const value = suggestion.value
        const ok =
            value.tipo === "visita"
                ? await createAppointment.mutateAsync({ tipo: "visita", clientId: client.id, data: value.data, inicio: value.inicio, fim: value.fim, observacoes: value.motivo }).catch(() => null)
                : await createTask.mutateAsync({ titulo: value.titulo, clientId: client.id, prazo: value.prazo }).catch(() => null)
        if (ok) close()
    }
    const adjust = () => {
        if (!suggestion || !client) return
        const value = suggestion.value
        if (value.tipo === "visita") setAppointment({ mode: "create", prefill: { client, tipo: "visita", data: value.data, inicio: value.inicio, fim: value.fim } })
        else setTask({ client, titulo: value.titulo, prazo: value.prazo })
        close()
    }

    return (
        <>
            <Dialog open={open} onOpenChange={(next) => !next && close()}>
                <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{suggestion ? "Visita finalizada" : "Check-out"}</DialogTitle>
                        <DialogDescription>{current ? `Visita em ${current.clientNome}.` : ""}</DialogDescription>
                    </DialogHeader>
                    <AnimatePresence mode="wait" initial={false}>
                        {suggestion && client ? (
                            <motion.div key="next" {...step}>
                                <NextStepSuggestion suggestion={suggestion.value} clientNome={client.nome} canCreate={can("agenda.own")} pending={createAppointment.isPending || createTask.isPending} onConfirm={() => void confirm()} onAdjust={adjust} onDiscard={close} />
                            </motion.div>
                        ) : target ? (
                            <motion.div key="form" {...step}>
                                <CheckOutForm target={target} onCancel={close} onDone={done} />
                            </motion.div>
                        ) : null}
                    </AnimatePresence>
                </DialogContent>
            </Dialog>
            <AppointmentFormDialog state={appointment} onOpenChange={(next) => !next && setAppointment(null)} />
            <TaskFormDialog prefill={task} onOpenChange={(next) => !next && setTask(null)} />
        </>
    )
}
