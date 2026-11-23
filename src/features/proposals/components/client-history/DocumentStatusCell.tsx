"use client"

import { StatusBadge, type StatusTone } from "@/components/crm/status-badge"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import type { ClientDocumentDto } from "../../types"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import { cancellationHint, documentStatus, documentStatusLabel, secondaryChips, type DocumentStatus, type SecondaryChip } from "../../utils/client-history"

const TONE: Record<DocumentStatus, StatusTone> = {
    aguardando: "info",
    aprovada: "success",
    reprovada: "danger",
    vencida: "warning",
    substituida: "neutral",
    cancelada: "neutral",
}
const CHIP_LABEL: Record<SecondaryChip, string> = { desatualizada: "Desatualizada", nao_enviada: "Não enviada" }
const CHIP_TONE: Record<SecondaryChip, StatusTone> = { desatualizada: "warning", nao_enviada: "neutral" }

/** Coluna Status: o status único (chip) e os chips menores; Cancelada mostra a causa na dica. */
export function DocumentStatusCell({ doc }: { doc: ClientDocumentDto }) {
    const { board } = useFunnelBoard()
    const status = documentStatus(doc)
    const hint = status === "cancelada" ? cancellationHint(doc, board) : null
    const main = (
        <StatusBadge tone={TONE[status]} tabIndex={hint ? 0 : undefined} data-testid="document-status">
            {documentStatusLabel(doc, status)}
        </StatusBadge>
    )
    return (
        <span className="flex min-w-0 flex-wrap items-center gap-1">
            {hint ? (
                <TooltipProvider delayDuration={200}>
                    <Tooltip>
                        <TooltipTrigger asChild>{main}</TooltipTrigger>
                        <TooltipContent className="max-w-xs">{hint}</TooltipContent>
                    </Tooltip>
                </TooltipProvider>
            ) : (
                main
            )}
            {secondaryChips(doc, status).map((chip) => (
                <StatusBadge key={chip} tone={CHIP_TONE[chip]} className="px-1.5 py-0 text-[10px]">
                    {CHIP_LABEL[chip]}
                </StatusBadge>
            ))}
        </span>
    )
}
