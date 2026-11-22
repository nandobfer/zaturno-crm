import { Lozenge } from "@/components/zaturno/lozenge"
import { cn } from "@/lib/utils"
import type { CompanyPlanBadgeDto } from "../types"
import { formatFullDate } from "../utils/format"

/** Texto completo do selo, para a dica e o leitor de tela. */
export function companyPlanBadgeText(plano: CompanyPlanBadgeDto): string {
    const label = `Plano ${plano.nome}`
    return plano.descontinuadoAte ? `${label} — descontinuado, vale até ${formatFullDate(plano.descontinuadoAte)}` : label
}

/**
 * Selo do plano em vigor no cartão do hub (ZC-12): "Plano {nome}"; descontinuado, em amarelo, com a data até a qual
 * ainda vale na dica e em texto para o leitor de tela (`id`, para o link do cartão apontar com `aria-describedby`).
 */
export function CompanyPlanBadge({ plano, id, className }: { plano: CompanyPlanBadgeDto; id?: string; className?: string }) {
    const text = companyPlanBadgeText(plano)
    return (
        <span data-testid="company-plan-badge" title={text} className={cn("inline-flex", className)}>
            <Lozenge aria-hidden appearance={plano.descontinuadoAte ? "warning" : "information"} className="max-w-full overflow-hidden shadow-sm">
                {`Plano ${plano.nome}`}
            </Lozenge>
            <span id={id} className="sr-only">
                {text}
            </span>
        </span>
    )
}
