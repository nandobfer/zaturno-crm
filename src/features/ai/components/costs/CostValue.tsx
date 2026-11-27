"use client"

import { formatBrl, formatUsd } from "@/features/ai-billing/money"

/**
 * Valor de custo em US$ com o R$ embaixo (ZC-63). Desconhecido aparece "—" (nunca zero); `*` marca o total
 * parcial (alguma chamada sem preço) e "R$ indisponível" quando falta a cotação PTAX.
 */
export function CostValue({ usd, brl, partial = false, estimated = false }: { usd: number | null | undefined; brl: number | null | undefined; partial?: boolean; estimated?: boolean }) {
    if (typeof usd !== "number") return <span className="text-subtle">—</span>
    const marks = `${partial ? " *" : ""}${estimated ? " ~" : ""}`
    const brlText = typeof brl === "number" ? formatBrl(brl) : "R$ indisponível"
    return (
        <span className="inline-flex flex-col leading-tight" title={`${formatUsd(usd)} · ${brlText}${partial ? " · parcial" : ""}${estimated ? " · estimado" : ""}`}>
            <span>
                {formatUsd(usd)}
                {marks ? <span className="text-subtle">{marks}</span> : null}
            </span>
            <span className="text-body-small font-normal text-subtle">{brlText}</span>
        </span>
    )
}
