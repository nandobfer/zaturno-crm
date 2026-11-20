import { Bot } from "lucide-react"
import { cn } from "@/lib/utils"

/** Selo da conversa com o Agente Vendedor: "Agente atendendo" ou "Passada pelo agente". */
export function AgentBadge({ status, className }: { status: "atendendo" | "passada"; className?: string }) {
    return (
        <span data-agente={status} className={cn("inline-flex items-center gap-0.5 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-950/60 dark:text-sky-200", className)}>
            <Bot className="h-2.5 w-2.5" aria-hidden /> {status === "atendendo" ? "Agente atendendo" : "Passada pelo agente"}
        </span>
    )
}
