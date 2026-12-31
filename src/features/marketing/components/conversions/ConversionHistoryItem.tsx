"use client"

import { ChevronRight } from "lucide-react"
import { DELIVERY_STATUS_LABELS } from "../../conversions/constants"
import type { ConversionDto } from "../../conversions/types"
import { ConversionStatus, formatMoney, formatWhen } from "./ConversionStatus"

export const conversionName = (conversion: Pick<ConversionDto, "eventos">) => conversion.eventos.map((event) => event.nome).join(" · ")

export function ConversionHistoryItem({ conversion, onOpen }: { conversion: ConversionDto; onOpen: () => void }) {
    const valor = formatMoney(conversion)
    return (
        <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-lg border p-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focused">
            <span className="min-w-0 flex-1 space-y-0.5">
                <span className="block text-sm font-medium wrap-anywhere">{conversionName(conversion)}</span>
                <span className="block text-xs text-muted-foreground">
                    {conversion.origemFato} · {formatWhen(conversion.ocorridaEm)}
                </span>
                {conversion.destinos.map((item) => (
                    <span key={item.id} className="block text-xs text-muted-foreground wrap-anywhere">
                        {item.conexaoNome}: {DELIVERY_STATUS_LABELS[item.situacao]}
                    </span>
                ))}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
                {valor && <span className="text-sm font-medium tabular-nums">{valor}</span>}
                <ConversionStatus status={conversion.situacao} />
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
    )
}
