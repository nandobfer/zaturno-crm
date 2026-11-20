import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"

/** Seção de uma etapa do assistente de campanha: título com ícone, descrição e separador. */
export function StepSection({ icon: Icon, title, description, action, children }: { icon: LucideIcon; title: string; description?: string; action?: ReactNode; children: ReactNode }) {
    return (
        <section className="space-y-4 border-b pb-6 last:border-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                        <Icon className="h-4 w-4 text-primary" aria-hidden /> {title}
                    </h3>
                    {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
                </div>
                {action}
            </div>
            {children}
        </section>
    )
}
