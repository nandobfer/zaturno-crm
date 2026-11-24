"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Info, RefreshCw, Wallet } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { useCampaignCost } from "../../hooks/useCampaignDispatch"

const CATEGORY_LABEL: Record<string, string> = { MARKETING: "Marketing", UTILITY: "Utilidade", AUTHENTICATION: "Autenticação", SERVICE: "Serviço" }

/** Custo REAL da campanha (Meta), rateado pelo volume do número de envio. Sem custo estimado. */
export function CampaignCostCard({ campaignId }: { campaignId: string }) {
    const query = useCampaignCost(campaignId, true)
    const reduceMotion = useReducedMotion()
    const data = query.data
    const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: data?.moeda ?? "BRL" })
    const key = query.isPending ? "loading" : query.isError ? "error" : data?.disponivel ? "ready" : "empty"
    return (
        <section className="space-y-2 rounded-md border p-4" aria-label="Custo real">
            <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                    <Wallet className="h-4 w-4" aria-hidden /> Custo real (Meta)
                </h3>
                <Button appearance="subtle" size="sm" iconBefore={RefreshCw} isLoading={query.isFetching} loadingLabel="Atualizando" onClick={() => void query.refetch()}>
                    Atualizar
                </Button>
            </div>
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={key} initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={reduceMotion ? undefined : { opacity: 0 }} transition={{ duration: 0.18 }}>
                    {query.isPending ? (
                        <Skeleton shape="rect" className="h-14" />
                    ) : query.isError ? (
                        <div className="flex items-center justify-between gap-3 text-xs text-destructive">
                            <span>{apiErrorMessage(query.error, "Não foi possível obter o custo real na Meta.")}</span>
                            <Button size="sm" onClick={() => void query.refetch()}>
                                Tentar novamente
                            </Button>
                        </div>
                    ) : !data?.disponivel || data.custo === null ? (
                        <p className="text-xs text-muted-foreground">{data?.motivo}</p>
                    ) : (
                        <div className="space-y-2">
                            <AnimatedNumber value={data.custo} formatter={money} className="font-mono text-2xl font-semibold tabular-nums" />
                            {data.porCategoria.length > 0 && (
                                <ul className="space-y-0.5 text-xs text-muted-foreground">
                                    {data.porCategoria.map((item) => (
                                        <li key={item.categoria} className="flex justify-between gap-2 tabular-nums">
                                            <span>
                                                {CATEGORY_LABEL[item.categoria] ?? item.categoria} · {item.entregues.toLocaleString("pt-BR")} de {item.volumeNumero.toLocaleString("pt-BR")} cobradas no número
                                            </span>
                                            <span className="text-foreground">{money(item.custo)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {data.parcial && (
                                <p className="flex items-start gap-1 text-[11px] text-muted-foreground">
                                    <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden /> Parcial: a Meta consolida os valores em algumas horas.
                                </p>
                            )}
                            {data.avisos.map((aviso) => (
                                <p key={aviso} className="flex items-start gap-1 text-[11px] text-muted-foreground">
                                    <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden /> {aviso}
                                </p>
                            ))}
                        </div>
                    )}
                </motion.div>
            </AnimatePresence>
        </section>
    )
}
