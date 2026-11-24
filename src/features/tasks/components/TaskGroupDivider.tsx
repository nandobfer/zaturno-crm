"use client"

import { Badge } from "@/components/zaturno/badge"
import { TASK_GROUP_LABELS, type TaskStatus } from "../constants"

/** Divisor de grupo da lista de tarefas (ZC-40): rótulo da situação, total do grupo no filtro e uma linha sutil até o fim. */
export function TaskGroupDivider({ grupo, total }: { grupo: TaskStatus; total: number }) {
    return (
        <div role="separator" aria-label={`${TASK_GROUP_LABELS[grupo]}: ${total}`} className="flex items-center gap-2 px-3 pt-4 pb-2" data-testid={`task-group-${grupo}`}>
            <span className="eyebrow shrink-0 text-subtle">{TASK_GROUP_LABELS[grupo]}</span>
            <Badge count={total} max={9999} />
            <span aria-hidden className="h-px flex-1 bg-border" />
        </div>
    )
}
