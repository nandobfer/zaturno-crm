"use client"

import { motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { listContainer, tableRow } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import type { IndicationResultsDto, ResponseRate } from "../../types"

const percent = (rate: ResponseRate) => (rate.taxa === null ? "—" : `${(rate.taxa * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`)

/** Diferença em pontos percentuais: "+4,5 p.p." (verde quando os indicados respondem mais). */
export function ppText(value: number | null): string {
    if (value === null) return "—"
    return `${value > 0 ? "+" : ""}${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} p.p.`
}

/** Por campanha aprovada: taxa dos indicados × não indicados e a diferença em pontos percentuais. */
export function ResultsCampaignTable({ campaigns }: { campaigns: IndicationResultsDto["campanhas"] }) {
    return (
        <section className="overflow-x-auto rounded-md border bg-card" aria-label="Taxa de resposta por campanha">
            <table className="w-full min-w-[640px] text-sm">
                <thead>
                    <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                        <th className="p-3 font-medium">Campanha</th>
                        <th className="p-3 text-right font-medium">Indicados</th>
                        <th className="p-3 text-right font-medium">Não indicados</th>
                        <th className="p-3 text-right font-medium">Diferença</th>
                    </tr>
                </thead>
                <motion.tbody variants={listContainer} initial="hidden" animate="visible">
                    {campaigns.map((campaign) => (
                        <motion.tr key={campaign.id} variants={tableRow} className="border-b last:border-0">
                            <td className="p-3">
                                <span className="block font-medium">
                                    {campaign.codigo} · {campaign.nome}
                                </span>
                                {campaign.aprovadaEm && <span className="text-xs text-muted-foreground">Aprovada em {format(new Date(campaign.aprovadaEm), "dd/MM/yyyy", { locale: ptBR })}</span>}
                            </td>
                            <td className="p-3 text-right tabular-nums">
                                {percent(campaign.indicados)} <span className="block text-xs text-muted-foreground">{campaign.indicados.enviados.toLocaleString("pt-BR")} enviados</span>
                            </td>
                            <td className="p-3 text-right tabular-nums">
                                {percent(campaign.naoIndicados)} <span className="block text-xs text-muted-foreground">{campaign.naoIndicados.enviados.toLocaleString("pt-BR")} enviados</span>
                            </td>
                            <td className={cn("p-3 text-right font-semibold tabular-nums", campaign.diferencaPp === null ? "text-muted-foreground" : campaign.diferencaPp >= 0 ? "text-success" : "text-warning")}>
                                {ppText(campaign.diferencaPp)}
                            </td>
                        </motion.tr>
                    ))}
                </motion.tbody>
            </table>
        </section>
    )
}
