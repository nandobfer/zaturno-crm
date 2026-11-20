import { cn } from "@/lib/zaturno/utils"
import type { AlertBand, ActiveAlertType } from "../constants"
import { ALERT_TYPE_ICONS } from "../utils/alert-display"

const TONE: Record<AlertBand, string> = {
    agir_agora: "bg-danger text-icon-danger",
    atencao: "bg-warning text-icon-warning",
    acompanhar: "bg-information text-icon-information",
}

/** Ícone do tipo de alerta num quadrado de 32px, no tom da faixa de urgência. */
export function AlertIcon({ tipo, faixa, className }: { tipo: ActiveAlertType; faixa: AlertBand; className?: string }) {
    const Icon = ALERT_TYPE_ICONS[tipo]
    return (
        <span aria-hidden className={cn("flex size-400 shrink-0 items-center justify-center rounded-200", TONE[faixa], className)}>
            <Icon className="h-4 w-4" />
        </span>
    )
}
