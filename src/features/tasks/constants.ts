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

/**
 * Ordem dos grupos da lista de tarefas (ZC-40): o grupo é o status efetivo. Fonte única da ordem do servidor (paginação
 * por segmentos) e da tela (divisores e reagrupamento otimista).
 */
export const TASK_GROUP_ORDER = ["atrasada", "aberta", "concluida", "cancelada"] as const satisfies readonly TaskStatus[]

export const TASK_GROUP_LABELS: Record<TaskStatus, string> = {
    atrasada: "Atrasadas",
    aberta: "Pendentes",
    concluida: "Concluídas",
    cancelada: "Canceladas",
}

/** Eventos do histórico da tarefa. */
export const TASK_HISTORY_TYPES = ["criada", "repassada", "adiada", "editada", "concluida", "reaberta", "cancelada"] as const
export type TaskHistoryType = (typeof TASK_HISTORY_TYPES)[number]

/** Status efetivo: aberta com prazo vencido vira "Atrasada". `today` = dia de Brasília (`YYYY-MM-DD`). */
export function taskStatus(status: TaskStoredStatus, prazo: string, today: string): TaskStatus {
    if (status === "aberta" && prazo < today) return "atrasada"
    return status
}

/** Evento de tempo real (canais da empresa e da filial do cliente + do responsável). */
export const TASKS_EVENT = "tasks-changed"

export const TASKS_PAGE_SIZE = 50
