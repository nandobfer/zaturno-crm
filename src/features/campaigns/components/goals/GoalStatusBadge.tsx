import { CheckCircle2, CircleDashed, Clock, Gauge, TrendingDown, XCircle } from "lucide-react"
import { StatusBadge } from "@/components/crm/status-badge"
import { GOAL_STATUS_LABEL, GOAL_STATUS_TONE, type GoalStatus } from "../../constants"

const ICON: Record<GoalStatus, typeof Gauge> = {
    nao_iniciada: CircleDashed,
    no_ritmo: Gauge,
    abaixo_ritmo: TrendingDown,
    atingida: CheckCircle2,
    nao_atingida: XCircle,
    aguardando: Clock,
}

/** Status da meta sempre em texto (a cor só reforça). */
export function GoalStatusBadge({ status }: { status: GoalStatus }) {
    const Icon = ICON[status]
    return (
        <StatusBadge tone={GOAL_STATUS_TONE[status]} data-testid="goal-status">
            <Icon className="h-3 w-3" aria-hidden />
            {GOAL_STATUS_LABEL[status]}
        </StatusBadge>
    )
}
