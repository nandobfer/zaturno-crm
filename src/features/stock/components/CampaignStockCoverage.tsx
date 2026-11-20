"use client"

import { useMemo } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Info, Warehouse } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/crm/table"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { useOffer } from "@/features/offers/hooks/useOffers"
import { useGoalTypes } from "@/features/goal-types/hooks/useGoalTypes"
import type { CampaignInput } from "@/features/campaigns/schemas"
import { useBranchStock } from "../hooks/useBranchStock"
import { useStockDemand } from "../hooks/useStockDemand"
import { coverageStatus, forecastDemand, NO_GOAL_WARNING } from "../utils/stock-coverage"
import { CoverageStatusBadge } from "./CoverageStatusBadge"
import { StockStatusBadge } from "./StockStatusBadge"

/** Produtos que a campanha divulga: os avulsos ou os da oferta escolhida. */
function useCampaignProductIds(values: Pick<CampaignInput, "oferta" | "offerId">): { ids: string[]; isLoading: boolean } {
    const modo = values.oferta?.modo ?? (values.offerId ? "oferta" : "nenhuma")
    const offer = useOffer(modo === "oferta" ? (values.offerId ?? null) : null)
    return useMemo(() => {
        if (modo === "produtos") return { ids: values.oferta?.productIds ?? [], isLoading: false }
        if (modo === "oferta") return { ids: (offer.data?.itens ?? []).map((item) => item.productId), isLoading: offer.isLoading }
        return { ids: [], isLoading: false }
    }, [modo, values.oferta?.productIds, offer.data, offer.isLoading])
}

const formatDemand = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })

/**
 * Bloco "Cobertura do estoque" (issue #116, seção 5.3; demanda na issue #125) — etapa Confirmar, detalhe
 * e aprovação. Por produto: o Disponível somado nas filiais da campanha, a Demanda prevista (total
 * comprado em 12 meses pelo segmento × Meta de conversão) e a cobertura (Cobre, Cobre parcialmente,
 * Não cobre ou Sem histórico para prever). Sem histórico de compras configurado, o motivo aparece no
 * lugar. Não bloqueia o envio. Sem estoque na empresa ou sem permissão, nada aparece.
 */
export function CampaignStockCoverage({ values }: { values: Pick<CampaignInput, "oferta" | "offerId" | "segmento" | "metas"> }) {
    const reduce = useReducedMotion()
    const products = useCampaignProductIds(values)
    const filiais = values.segmento.filiais
    const filialIds = useMemo(() => (filiais === "todas" ? null : filiais), [filiais])
    const stock = useBranchStock(products.ids, filialIds)
    const goalTypes = useGoalTypes(stock.enabled && products.ids.length > 0)
    const demand = useStockDemand(values, stock.enabled && products.ids.length > 0)
    if (!stock.enabled || (products.ids.length === 0 && !products.isLoading)) return null
    const conversionTypes = new Set((goalTypes.data ?? []).filter((type) => type.metrica === "conversao").map((type) => type.id))
    const meta = (values.metas ?? []).find((item) => conversionTypes.has(item.goalTypeId))
    const demandById = new Map((demand.data?.produtos ?? []).map((item) => [item.productId, item]))
    const demandReady = Boolean(demand.data?.disponivel)
    const demandReason = demand.data && !demand.data.disponivel ? demand.data.motivo : null

    return (
        <motion.section initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="space-y-3" aria-label="Cobertura do estoque" data-testid="campaign-stock-coverage">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Warehouse className="h-4 w-4 text-primary" aria-hidden /> Cobertura do estoque
            </h3>
            {goalTypes.data && <p className="text-xs text-muted-foreground">{meta ? `Meta de conversão: ${meta.valor.toLocaleString("pt-BR")}%` : NO_GOAL_WARNING}</p>}
            {stock.isLoading || products.isLoading ? (
                <div aria-busy="true">
                    <Skeleton shape="rect" className="h-24" />
                </div>
            ) : (
                <div className="overflow-hidden rounded-md border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Produto</TableHead>
                                <TableHead className="text-right">Disponível nas filiais</TableHead>
                                <TableHead>Situação nas filiais</TableHead>
                                <TableHead className="text-right">Demanda prevista</TableHead>
                                <TableHead>Cobertura</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {products.ids.map((id) => {
                                const row = stock.row(id)
                                const warning = stock.warning(id)
                                const item = demandById.get(id)
                                const forecast = demandReady ? forecastDemand(item?.total12m ?? null, meta ? meta.valor : null) : null
                                return (
                                    <TableRow key={id}>
                                        <TableCell className="text-sm">{row?.nome ?? "Produto"}</TableCell>
                                        <TableCell className="text-right font-mono tabular-nums">
                                            <AnimatedNumber value={stock.available(id)} />
                                        </TableCell>
                                        <TableCell>{warning ? <StockStatusBadge situacao={warning.selo} /> : <span className="text-xs text-muted-foreground">—</span>}</TableCell>
                                        <TableCell className="text-right font-mono tabular-nums" data-testid={`demanda-${id}`}>
                                            {demand.isLoading ? <Skeleton width="2.5rem" className="ml-auto h-4" /> : forecast !== null ? <AnimatedNumber value={forecast} formatter={formatDemand} /> : <span className="text-xs text-muted-foreground">—</span>}
                                        </TableCell>
                                        <TableCell data-testid={`cobertura-${id}`}>
                                            {demand.isLoading ? <Skeleton width="4rem" className="h-4" /> : demandReady ? <CoverageStatusBadge status={coverageStatus(stock.available(id), forecast)} /> : <span className="text-xs text-muted-foreground">—</span>}
                                        </TableCell>
                                    </TableRow>
                                )
                            })}
                        </TableBody>
                    </Table>
                </div>
            )}
            <AnimatePresence initial={false}>
                {demandReason && (
                    <motion.p key="motivo" initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="flex items-center gap-1.5 overflow-hidden text-xs text-muted-foreground" role="status">
                        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        Demanda prevista e cobertura indisponíveis: {demandReason}
                    </motion.p>
                )}
            </AnimatePresence>
            {demand.isError && (
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" role="alert">
                    Não foi possível calcular a demanda prevista agora. O envio não depende dela.
                    <Button size="sm" onClick={() => void demand.refetch()}>
                        Tentar novamente
                    </Button>
                </p>
            )}
        </motion.section>
    )
}
