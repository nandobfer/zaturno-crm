"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Truck } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { useClientFleet } from "../../hooks/useClientPanels"
import { formatQuantity, type PanelCardProps } from "./panel-format"

const fade = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }
const VISIBLE = 8

function years(min: number | null, max: number | null): string {
    if (!min || !max) return ""
    return min === max ? String(min) : `${min}–${max}`
}

/** Frota do cliente na fonte (na hora): veículos de que ele é dono, por modelo. */
export function ClientFleetCard({ clientId, fonte, legenda }: PanelCardProps) {
    const fleet = useClientFleet(clientId, true)
    const [expanded, setExpanded] = useState(false)
    const data = fleet.data
    const rows = data ? (expanded ? data.modelos : data.modelos.slice(0, VISIBLE)) : []

    return (
        <section className="rounded-xl border p-4" aria-labelledby="client-fleet-title">
            <div className="mb-3 flex items-baseline justify-between gap-2">
                <h2 id="client-fleet-title" className="text-sm font-semibold">Frota</h2>
                <span className="text-[11px] text-muted-foreground">{legenda}</span>
            </div>
            <AnimatePresence mode="wait" initial={false}>
                {fleet.isLoading ? (
                    <motion.div key="loading" {...fade}>
                        <Skeleton shape="rect" height="5rem" />
                    </motion.div>
                ) : fleet.error ? (
                    <motion.div key="error" {...fade}>
                        <ErrorState title="Não foi possível carregar a frota" description={apiErrorMessage(fleet.error, "Tente de novo em alguns minutos.")} onRetry={() => void fleet.refetch()} />
                    </motion.div>
                ) : !data?.vinculado ? (
                    <motion.p key="unlinked" {...fade} className="text-xs text-muted-foreground">
                        Este cliente não veio do {fonte} (cadastro ou planilha): a frota aparece para clientes sincronizados.
                    </motion.p>
                ) : data.total === 0 ? (
                    <motion.p key="empty" {...fade} className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Truck className="h-4 w-4" aria-hidden /> Nenhum veículo deste cliente nas oficinas e concessionárias do grupo.
                    </motion.p>
                ) : (
                    <motion.div key="content" {...fade} className="space-y-2 text-xs">
                        <p className="flex items-center gap-2 text-sm">
                            <Truck className="h-4 w-4 text-muted-foreground" aria-hidden />
                            <span>
                                <span className="font-semibold tabular-nums">{formatQuantity(data.total)}</span> {data.total === 1 ? "veículo conhecido" : "veículos conhecidos"} pelo grupo
                            </span>
                        </p>
                        <ul className="divide-y">
                            <AnimatePresence initial={false}>
                                {rows.map((row) => (
                                    <motion.li key={row.modelo ?? "—"} {...fade} className="flex items-baseline justify-between gap-2 py-1.5">
                                        <span className={row.modelo ? "min-w-0 truncate" : "min-w-0 truncate italic text-muted-foreground"} title={row.modelo ?? undefined}>
                                            {row.modelo ?? "Modelo não informado"}
                                        </span>
                                        <span className="shrink-0 tabular-nums text-muted-foreground">
                                            {years(row.anoMin, row.anoMax) && <span className="mr-2">{years(row.anoMin, row.anoMax)}</span>}
                                            <span className="font-medium text-foreground">{formatQuantity(row.quantidade)}</span>
                                        </span>
                                    </motion.li>
                                ))}
                            </AnimatePresence>
                        </ul>
                        {data.modelos.length > VISIBLE && (
                            <Button appearance="subtle" size="sm" fullWidth onClick={() => setExpanded((value) => !value)}>
                                {expanded ? "Mostrar menos" : `Ver todos os ${data.modelos.length} modelos`}
                            </Button>
                        )}
                        <p className="text-[11px] text-muted-foreground">Veículos registrados nas oficinas e concessionárias do grupo; o ano é o do modelo.</p>
                    </motion.div>
                )}
            </AnimatePresence>
        </section>
    )
}
