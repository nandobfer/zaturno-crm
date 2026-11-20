import { AlertTriangle, CheckCircle2, CircleDot, XCircle } from "lucide-react"
import { StatusBadge, type StatusTone } from "@/components/crm/status-badge"
import { TASK_STATUS_LABELS, type TaskStatus } from "../constants"

const TONE: Record<TaskStatus, StatusTone> = { aberta: "info", atrasada: "danger", concluida: "success", cancelada: "neutral" }
const ICON = { aberta: CircleDot, atrasada: AlertTriangle, concluida: CheckCircle2, cancelada: XCircle } as const

/** Selo do status da tarefa (Aberta, Atrasada em destaque, Concluída, Cancelada). */
export function TaskStatusBadge({ status }: { status: TaskStatus }) {
    const Icon = ICON[status]
    return (
        <StatusBadge tone={TONE[status]} data-status={status}>
            <Icon className="h-3 w-3" aria-hidden />
            {TASK_STATUS_LABELS[status]}
        </StatusBadge>
    )
}
