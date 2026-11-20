"use client"

import { CalendarClock } from "lucide-react"
import { brl } from "@/features/offers/components/shared/PriceTag"
import { dayLabel } from "../../utils/price-groups"
import type { ProductDto } from "../../types"

/** Selo "Novo preço em dd/MM" (card e lista), com o valor novo na dica. */
export function NextPriceBadge({ proximo }: { proximo: ProductDto["precoUf"]["proximo"] }) {
    if (!proximo) return null
    const day = dayLabel(proximo.vigenteDesde).slice(0, 5)
    return (
        <span
            className="inline-flex items-center gap-1 rounded bg-warning px-1.5 py-0.5 text-[10px] font-medium text-warning"
            title={`A partir de ${dayLabel(proximo.vigenteDesde)}: ${proximo.valor === null ? "sem preço" : brl(proximo.valor)}`}
        >
            <CalendarClock className="h-2.5 w-2.5" aria-hidden />
            Novo preço em {day}
        </span>
    )
}
