import { TASK_GROUP_ORDER, type TaskStatus } from "../constants"
import type { TaskSituation } from "../schemas"
import type { TaskDto } from "../types"

/** Linha da lista de tarefas: o divisor de um grupo (situação) ou uma tarefa. */
export type TaskListRow = { kind: "divider"; key: string; grupo: TaskStatus; total: number } | { kind: "task"; key: string; task: TaskDto }

/** Situações que misturam grupos e por isso mostram os divisores na lista (ZC-40). */
export const GROUPED_SITUATIONS: readonly TaskSituation[] = ["todas", "pendentes"]

const rank = (status: TaskStatus) => TASK_GROUP_ORDER.indexOf(status)
const byDeadline = (status: TaskStatus) => status === "atrasada" || status === "aberta"

/**
 * Linhas da lista na ordem dos grupos (`TASK_GROUP_ORDER`): ordenação estável por grupo e, em Atrasadas e Pendentes,
 * pelo prazo (como no servidor). Assim a tarefa concluída ou reaberta muda de grupo na hora, pela resposta otimista.
 * Com `grouped`, um divisor abre cada grupo presente, com o total do grupo no filtro inteiro (`grupos` do servidor).
 */
export function taskListRows(items: readonly TaskDto[], grouped: boolean, grupos?: Partial<Record<TaskStatus, number>>): TaskListRow[] {
    const sorted = items
        .map((task, index) => ({ task, index }))
        .sort((a, b) => {
            const byGroup = rank(a.task.status) - rank(b.task.status)
            if (byGroup !== 0) return byGroup
            if (byDeadline(a.task.status) && a.task.prazo !== b.task.prazo) return a.task.prazo < b.task.prazo ? -1 : 1
            return a.index - b.index
        })
        .map(({ task }) => task)
    const rows: TaskListRow[] = []
    let current: TaskStatus | null = null
    for (const task of sorted) {
        if (grouped && task.status !== current) {
            current = task.status
            const loaded = sorted.filter((item) => item.status === task.status).length
            rows.push({ kind: "divider", key: `group-${task.status}`, grupo: task.status, total: Math.max(grupos?.[task.status] ?? 0, loaded) })
        }
        rows.push({ kind: "task", key: task.id, task })
    }
    return rows
}
