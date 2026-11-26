import { Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Selo de conteúdo sugerido pela IA que ainda precisa de revisão (fichas do Agente Vendedor, pesos e
 * produtos afins do Classificador). Sai quando alguém salva ou ativa.
 */
export function AiSuggestedBadge({ children = "Sugerida pela IA", className }: { children?: React.ReactNode; className?: string }) {
    return (
        <span className={cn("inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-medium text-violet-700 dark:text-violet-300", className)}>
            <Sparkles className="h-3 w-3 shrink-0" aria-hidden /> {children}
        </span>
    )
}
