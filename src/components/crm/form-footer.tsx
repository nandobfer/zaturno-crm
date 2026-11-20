import type { ReactNode } from "react"
import { cn } from "@/lib/zaturno/utils"

/**
 * Rodapé de ações de formulário no padrão do CRM (`DetailActions`, `TabFooter`): linha com
 * borda superior e botões à direita. Nunca flutuante/sticky.
 */
export function FormFooter({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cn("flex flex-wrap items-center justify-end gap-2 border-t border-default pt-6", className)}>{children}</div>
}
