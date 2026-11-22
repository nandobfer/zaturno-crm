import { Lozenge } from "@/components/zaturno/lozenge"
import { cn } from "@/lib/utils"
import type { CompanyPlanBadgeDto } from "../types"
import { formatFullDate } from "../utils/format"

/**
 * Selo do plano em vigor no cartão do hub (ZC-12): "Plano {nome}"; descontinuado, em amarelo, com a data até a qual
 * ainda vale na dica e no leitor de tela.
 */
export function CompanyPlanBadge({ plano, className }: { plano: CompanyPlanBadgeDto; className?: string }) {
    const label = `Plano ${plano.nome}`
    const hint = plano.descontinuadoAte ? `${label} — descontinuado, vale até ${formatFullDate(plano.descontinuadoAte)}` : label
    return (
        <Lozenge
            data-testid="company-plan-badge"
            appearance={plano.descontinuadoAte ? "warning" : "information"}
            title={hint}
            aria-label={hint}
            className={cn("shadow-sm", className)}
        >
            {label}
        </Lozenge>
    )
}
