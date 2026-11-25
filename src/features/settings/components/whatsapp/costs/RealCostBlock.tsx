"use client"

import { AnimatePresence, motion } from "framer-motion"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import { formatDayTime } from "@/features/company-plan/utils/format"
import { REAL_COST_UNAVAILABLE, formatBrl } from "@/features/whatsapp/costs/constants"
import type { RealCostDto } from "@/features/whatsapp/costs/types"

interface RealCostBlockProps {
    data: RealCostDto | undefined
    loading: boolean
    error: boolean
    fetching: boolean
    onRetry: () => void
}

/**
 * Bloco "Custo real na Meta" (ZC-45): o valor e a data da consulta, ou o motivo no lugar do valor; os avisos conhecidos
 * (crédito de parceria, 12 meses, número sem exibição, rateio). Falha da Meta fica só aqui, com "Tentar novamente".
 */
export function RealCostBlock({ data, loading, error, fetching, onRetry }: RealCostBlockProps) {
    const state = loading ? "loading" : error ? "error" : "data"
    return (
        <div className="flex h-full flex-col gap-1 rounded-lg border bg-muted/30 p-4" data-testid="real-cost-block">
            <p className="text-xs text-muted-foreground">Custo real na Meta</p>
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="flex flex-col gap-1">
                    {state === "loading" && <Skeleton shape="rect" height="2rem" />}
                    {state === "error" && (
                        <>
                            <p className="text-sm font-medium">{REAL_COST_UNAVAILABLE}</p>
                            <Button type="button" appearance="subtle" iconBefore={RefreshCw} isLoading={fetching} onClick={onRetry} className="self-start">
                                Tentar novamente
                            </Button>
                        </>
                    )}
                    {state === "data" && data && (
                        <>
                            {data.disponivel && data.custo !== null ? (
                                <p className="break-words text-lg font-semibold tabular-nums">{formatBrl(data.custo)}</p>
                            ) : (
                                <p className="text-sm font-medium">{data.motivo}</p>
                            )}
                            <p className="text-xs text-muted-foreground">Consultado em {formatDayTime(data.consultadoEm)}{data.parcial && data.disponivel ? " · a Meta ainda pode consolidar o último dia" : ""}</p>
                            {data.avisos.map((aviso) => (
                                <p key={aviso} className="text-xs text-muted-foreground" role="note">
                                    {aviso}
                                </p>
                            ))}
                        </>
                    )}
                </motion.div>
            </AnimatePresence>
        </div>
    )
}
