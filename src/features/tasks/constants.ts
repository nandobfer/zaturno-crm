/** Tarefas do vendedor (issue #89). Módulo PURO: compartilhado por modelo, API e telas. */

/** Status gravados. "Atrasada" é derivada: aberta com o prazo antes de hoje (Brasília). */
export const TASK_STORED_STATUSES = ["aberta", "concluida", "cancelada"] as const
export type TaskStoredStatus = (typeof TASK_STORED_STATUSES)[number]

export const TASK_STATUSES = ["aberta", "atrasada", "concluida", "cancelada"] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
    aberta: "Aberta",
    atrasada: "Atrasada",
    concluida: "Concluída",
    cancelada: "Cancelada",
}

/** Eventos do histórico da tarefa. */
export const TASK_HISTORY_TYPES = ["criada", "repassada", "adiada", "editada", "concluida", "cancelada"] as const
export type TaskHistoryType = (typeof TASK_HISTORY_TYPES)[number]

/** Status efetivo: aberta com prazo vencido vira "Atrasada". `today` = dia de Brasília (`YYYY-MM-DD`). */
export function taskStatus(status: TaskStoredStatus, prazo: string, today: string): TaskStatus {
    if (status === "aberta" && prazo < today) return "atrasada"
    return status
}

/** Evento de tempo real (canais da empresa e da filial do cliente + do responsável). */
export const TASKS_EVENT = "tasks-changed"

export const TASKS_PAGE_SIZE = 50
