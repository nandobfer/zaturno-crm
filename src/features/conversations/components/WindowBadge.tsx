import { formatDistanceStrict } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Timer } from "lucide-react"
import { cn } from "@/lib/utils"
import { windowState, type WindowState } from "../utils/window"

const TONES: Record<WindowState, string> = {
    nunca: "bg-muted text-muted-foreground",
    aberta: "bg-emerald-50 text-emerald-800",
    expirando: "bg-amber-50 text-amber-800",
    expirada: "bg-red-50 text-red-700",
}

export function windowLabel(expiresAt: string | null, now = new Date()): { state: WindowState; label: string } {
    const state = windowState(expiresAt, now)
    if (state === "nunca") return { state, label: "Janela de 24 h nunca aberta" }
    if (state === "expirada") return { state, label: "Janela de 24 h expirada" }
    const remaining = formatDistanceStrict(new Date(expiresAt!), now, { locale: ptBR })
    return { state, label: state === "expirando" ? `Janela expira em ${remaining}` : `Janela aberta · restam ${remaining}` }
}

/** Situação da janela de 24 h do WhatsApp no cabeçalho (FR-036): distingue "nunca abriu" de "expirou". */
export function WindowBadge({ expiresAt }: { expiresAt: string | null }) {
    const { state, label } = windowLabel(expiresAt)
    return (
        <span data-window={state} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", TONES[state])}>
            <Timer className="h-3 w-3" aria-hidden />
            {label}
        </span>
    )
}
