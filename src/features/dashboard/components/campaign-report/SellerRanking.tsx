"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Trophy } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { listItem } from "@/components/motion/presets"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { InitialsText } from "@/components/ui/initials-text"
import { cn } from "@/lib/utils"
import type { CampaignReportDto, RankingEntryDto, VolumeIndicatorRef } from "../../types"
import { sortRanking, type RankingOrder } from "../../utils/campaign-report-aggregate"
import { formatValue } from "../../utils/format"

type Ranking = NonNullable<CampaignReportDto["ranking"]>
type Scope = "filiais" | "empresa"

const PODIUM = [
    { height: "h-20", icon: "text-amber-500", bg: "bg-amber-500/10" },
    { height: "h-14", icon: "text-zinc-400", bg: "bg-zinc-400/10" },
    { height: "h-10", icon: "text-orange-700", bg: "bg-orange-700/10" },
] as const

function metricText(entry: RankingEntryDto, order: RankingOrder, indicators: VolumeIndicatorRef[]): string {
    if (order === "vendas") return `${formatValue(entry.vendas)} ${entry.vendas === 1 ? "venda" : "vendas"}`
    if (order === "valor") return formatValue(entry.valor, "brl")
    const indicator = indicators.find((item) => `volume:${item.id}` === order)
    return `${formatValue(entry.volumes[indicator?.id ?? ""] ?? 0, "quantity")} ${indicator?.unidade ?? ""}`.trim()
}

/** Ranking de vendedores da campanha: pódio, "(você)" destacado, ordenação e Minhas filiais × Empresa. */
export function SellerRanking({ ranking, indicators }: { ranking: Ranking; indicators: VolumeIndicatorRef[] }) {
    const [order, setOrder] = useState<RankingOrder>("vendas")
    const [scope, setScope] = useState<Scope>(ranking.podeAlternar ? "filiais" : "empresa")
    const effectiveOrder = order.startsWith("volume:") && !indicators.some((item) => `volume:${item.id}` === order) ? "vendas" : order
    const list = sortRanking(scope === "filiais" && ranking.filiais ? ranking.filiais : ranking.empresa, effectiveOrder)
    const podium = [1, 0, 2].map((position) => ({ position, entry: list[position] }))

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <OptionTabs
                    aria-label="Ordenar por"
                    size="xs"
                    value={effectiveOrder}
                    onChange={setOrder}
                    options={[{ value: "vendas", label: "Quantidade" }, ...indicators.map((item) => ({ value: `volume:${item.id}` as RankingOrder, label: item.nome })), { value: "valor", label: "Valor" }]}
                />
                {ranking.podeAlternar && (
                    <OptionTabs
                        aria-label="Abrangência"
                        size="xs"
                        value={scope}
                        onChange={setScope}
                        options={[
                            { value: "filiais", label: "Minhas filiais" },
                            { value: "empresa", label: "Empresa" },
                        ]}
                    />
                )}
            </div>
            {list.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">Nenhuma venda convertida nesta campanha ainda.</p>
            ) : (
                <>
                    <TooltipProvider delayDuration={150}>
                    <ol className="grid grid-cols-3 items-end gap-2" aria-label="Pódio">
                        {podium.map(({ position, entry }) =>
                            entry ? (
                                <motion.li key={entry.vendedorId} layout="position" data-posicao={position + 1} className="min-w-0">
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <button type="button" className="flex w-full min-w-0 flex-col items-center gap-1 rounded-md text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${position + 1}º lugar: ${entry.nome}`}>
                                                <span className={cn("grid h-10 w-10 place-items-center rounded-full text-xs font-semibold", entry.voce ? "bg-primary text-primary-foreground ring-2 ring-primary/30" : "bg-muted")}><InitialsText name={entry.nome} /></span>
                                                <span className={cn("w-full truncate text-xs font-medium", entry.voce && "text-primary")}>
                                                    {entry.nome}
                                                    {entry.voce && " (você)"}
                                                </span>
                                                <span className="font-mono text-[11px] text-muted-foreground">{metricText(entry, effectiveOrder, indicators)}</span>
                                                <div className={cn("flex w-full items-start justify-center gap-1 rounded-t-md pt-2", PODIUM[position]!.height, PODIUM[position]!.bg)}>
                                                    <Trophy className={cn("h-4 w-4", PODIUM[position]!.icon)} aria-hidden />
                                                    <span className="font-mono text-sm font-semibold">{position + 1}º</span>
                                                </div>
                                            </button>
                                        </TooltipTrigger>
                                        <TooltipContent className="text-xs">
                                            <p className="font-medium">{entry.nome}</p>
                                            <p className="text-muted-foreground">
                                                {[metricText(entry, "vendas", indicators), ...indicators.map((item) => metricText(entry, `volume:${item.id}`, indicators)), metricText(entry, "valor", indicators)].join(" · ")}
                                            </p>
                                            <p className="text-muted-foreground">{entry.oportunidades ? `${Math.round((entry.vendas / entry.oportunidades) * 100)}% de conversão sobre ${entry.oportunidades} oportunidades` : "Sem oportunidades"}</p>
                                        </TooltipContent>
                                    </Tooltip>
                                </motion.li>
                            ) : (
                                <li key={`vazio-${position}`} aria-hidden />
                            ),
                        )}
                    </ol>
                    </TooltipProvider>
                    <ol className="divide-y" start={1} aria-label="Classificação">
                        <AnimatePresence initial={false}>
                            {list.map((entry, index) => (
                                <motion.li
                                    key={entry.vendedorId}
                                    layout="position"
                                    variants={listItem}
                                    initial="hidden"
                                    animate="visible"
                                    exit="exit"
                                    className={cn("flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2 text-sm", entry.voce && "-mx-2 rounded-md bg-primary/5 px-2")}
                                >
                                    <span className="w-7 font-mono text-xs text-muted-foreground">{index + 1}º</span>
                                    <span className={cn("min-w-0 flex-1 truncate", entry.voce && "font-semibold text-primary")}>
                                        {entry.nome}
                                        {entry.voce && " (você)"}
                                    </span>
                                    <span className="font-mono text-xs tabular-nums">{metricText(entry, "vendas", indicators)}</span>
                                    {indicators.map((item) => (
                                        <span key={item.id} className="font-mono text-xs tabular-nums text-muted-foreground" title={item.nome}>
                                            {metricText(entry, `volume:${item.id}`, indicators)}
                                        </span>
                                    ))}
                                    <span className="font-mono text-xs tabular-nums">{formatValue(entry.valor, "brl")}</span>
                                    <span className="w-24 text-right font-mono text-[11px] text-muted-foreground" title="Vendas convertidas sobre as oportunidades da campanha">
                                        {entry.oportunidades ? `${Math.round((entry.vendas / entry.oportunidades) * 100)}% conversão` : "—"}
                                    </span>
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ol>
                </>
            )}
        </div>
    )
}
