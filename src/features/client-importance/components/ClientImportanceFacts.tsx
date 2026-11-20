"use client"

import { cn } from "@/lib/utils"
import { lastPurchaseText } from "@/features/portfolio/utils/format"
import type { ClientImportanceDto } from "../types"
import { ImportanceBadge, RevenueLine } from "./ImportanceBadge"

interface ClientImportanceFactsProps {
    importancia: ClientImportanceDto
    ultimaCompraEm: string | null
    className?: string
}

/**
 * Ficha do cliente (issue #87): selo da Importância e, abaixo da última compra, o faturamento de 12 meses
 * ("R$ {valor} em 12 meses" ou "Sem faturamento em 12 meses").
 */
export function ClientImportanceFacts({ importancia, ultimaCompraEm, className }: ClientImportanceFactsProps) {
    return (
        <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)} data-testid="client-importance">
            <ImportanceBadge importancia={importancia} />
            <span className="flex flex-col text-xs leading-tight">
                <span className="text-muted-foreground">Última compra: {lastPurchaseText(ultimaCompraEm)}</span>
                <RevenueLine faturamento12m={importancia.faturamento12m} className={cn("text-xs", importancia.faturamento12m > 0 ? "font-medium" : "text-muted-foreground")} />
            </span>
        </div>
    )
}
