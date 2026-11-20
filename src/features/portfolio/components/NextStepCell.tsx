import { AlertTriangle, CalendarClock, ListChecks } from "lucide-react"
import { getColor } from "@/lib/constants/color-palette"
import type { ClientNextStepDto } from "@/features/agenda/types"
import { nextStepParts } from "@/features/agenda/utils/format"

/** Coluna "Próximo passo" da Minha carteira: o próximo compromisso e as tarefas abertas ("Tarefa atrasada" em destaque). */
export function NextStepCell({ step }: { step: ClientNextStepDto | null }) {
    const parts = nextStepParts(step)
    if (parts.vazio) return <span className="min-w-0 truncate text-xs text-muted-foreground">Nada agendado</span>
    return (
        <span className="min-w-0 space-y-0.5 text-xs" data-testid="next-step">
            {parts.compromisso && (
                <span className="flex min-w-0 items-center gap-1">
                    <CalendarClock className="h-3 w-3 shrink-0" style={{ color: getColor(step?.compromisso?.cor).hex }} aria-hidden />
                    <span className="truncate">{parts.compromisso}</span>
                </span>
            )}
            {parts.tarefas &&
                (parts.atrasada ? (
                    <span className="flex min-w-0 items-center gap-1 font-semibold text-destructive">
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
                        <span className="truncate">{parts.tarefas}</span>
                    </span>
                ) : (
                    <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
                        <ListChecks className="h-3 w-3 shrink-0" aria-hidden />
                        <span className="truncate">{parts.tarefas}</span>
                    </span>
                ))}
        </span>
    )
}
