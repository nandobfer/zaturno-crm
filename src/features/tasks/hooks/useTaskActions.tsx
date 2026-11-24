"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useCompanyMembers } from "@/features/companies/hooks/useCompanyDirectory"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useAgendaAccess } from "@/features/agenda/hooks/useAgendaAccess"
import { TaskCancelDialog } from "../components/TaskCancelDialog"
import { TaskHistoryDialog } from "../components/TaskHistoryDialog"
import { TaskPostponeDialog } from "../components/TaskPostponeDialog"
import type { TaskRowActions } from "../components/TaskActionsMenu"
import type { TaskDto } from "../types"
import { useCancelTask, useCompleteTask, usePostponeTask, useReassignTask, useReopenTask } from "./useTaskMutations"

/**
 * Ações de tarefa compartilhadas pela tela Tarefas e pelo bloco da ficha: as mutações (otimistas,
 * com reversão) e os diálogos de Adiar, Cancelar e Histórico.
 */
export function useTaskActions({ withOpenClient = true }: { withOpenClient?: boolean } = {}) {
    const router = useRouter()
    const slug = useCompanySlug()
    const { canSeeTeam } = useAgendaAccess()
    const members = useCompanyMembers(canSeeTeam)
    const complete = useCompleteTask()
    const reopen = useReopenTask()
    const postpone = usePostponeTask()
    const cancel = useCancelTask()
    const reassign = useReassignTask()
    const [postponing, setPostponing] = useState<TaskDto | null>(null)
    const [cancelling, setCancelling] = useState<TaskDto | null>(null)
    const [history, setHistory] = useState<TaskDto | null>(null)

    const actions: TaskRowActions = {
        onComplete: (task) => complete.mutate(task),
        onReopen: (task) => reopen.mutate(task),
        onPostpone: setPostponing,
        onCancel: setCancelling,
        onHistory: setHistory,
        onOpenClient: withOpenClient ? (task) => router.push(`/${slug}/clientes/${task.clientId}`) : undefined,
        onReassign: canSeeTeam ? (task, member) => reassign.mutate({ task, responsavelId: member.id, responsavelNome: member.nome }) : undefined,
        members: members.data ?? [],
    }

    const dialogs = (
        <>
            <TaskPostponeDialog task={postponing} onOpenChange={(open) => !open && setPostponing(null)} onConfirm={(task, data) => postpone.mutate({ task, data })} />
            <TaskCancelDialog task={cancelling} onOpenChange={(open) => !open && setCancelling(null)} onConfirm={(task, data) => cancel.mutate({ task, data })} />
            <TaskHistoryDialog task={history} onOpenChange={(open) => !open && setHistory(null)} />
        </>
    )
    return { actions, dialogs }
}
