import { cn } from "@/lib/utils"

/** Estados do destinatário no disparo (`campaign_recipients`). */
export const RECIPIENT_STATE_LABEL: Record<string, string> = {
    pending: "Pendente",
    sending: "Enviando",
    sent: "Enviado",
    failed: "Falha",
    cancelled: "Cancelado",
    excluded: "Excluído",
}

const MUTED = "bg-neutral text-subtle"
const TONE: Record<string, string> = {
    pending: MUTED,
    sending: "bg-information text-information",
    sent: "bg-information text-information",
    delivered: "bg-success text-success",
    failed: "bg-danger text-danger",
    cancelled: `${MUTED} line-through`,
    excluded: `${MUTED} line-through`,
}

/** Pill do estado (padrão `StatusPill`): enviado vira Entregue/Lida quando a Meta confirma; falha na entrega = Falha. */
export function RecipientStatePill({ estado, entrega }: { estado: string; entrega: string | null }) {
    let key = estado
    let label = RECIPIENT_STATE_LABEL[estado] ?? estado
    if (estado === "sent" && (entrega === "delivered" || entrega === "read")) {
        key = "delivered"
        label = entrega === "read" ? "Lida" : "Entregue"
    } else if (estado === "sent" && entrega === "failed") {
        key = "failed"
        label = "Falha na entrega"
    }
    return <span className={cn("rounded-full px-2 py-1 text-xs font-bold", TONE[key] ?? MUTED)}>{label}</span>
}
