"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowRight, CalendarRange, Plus } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { COVERAGE_SITUATION_LABELS } from "../../constants"
import { useCoverages, usePortfolioSellers } from "../../hooks/usePortfolios"
import { useEndCoverage } from "../../hooks/usePortfolioMutations"
import type { CoverageDto } from "../../types"
import { formatDay } from "../../utils/coverage"
import { CoverageDialog } from "./CoverageDialog"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }

function CoverageRow({ coverage, canManage, onEnd }: { coverage: CoverageDto; canManage: boolean; onEnd: (coverage: CoverageDto) => void }) {
    const active = coverage.situacao === "ativa"
    return (
        <motion.li layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center gap-3 py-3" data-testid={`coverage-${coverage.id}`}>
            <span
                className={cn(
                    "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                    active ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400" : "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-300",
                )}
            >
                {COVERAGE_SITUATION_LABELS[coverage.situacao]}
            </span>
            <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                    {coverage.titularNome} <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-label="coberto por" /> {coverage.provisorioNome}
                </p>
                <p className="text-xs text-muted-foreground">
                    {formatDay(coverage.inicio)} a {formatDay(coverage.fim)} · {coverage.clientes === 1 ? "1 cliente" : `${coverage.clientes} clientes`}
                    {coverage.foraDaFilial > 0 && ` · ${coverage.foraDaFilial} fora (filial sem acesso)`}
                </p>
            </div>
            {canManage && (
                <Button size="sm" variant="outline" onClick={() => onEnd(coverage)}>
                    {active ? "Encerrar cobertura" : "Cancelar"}
                </Button>
            )}
        </motion.li>
    )
}

/** Aba Coberturas da tela Carteiras (issue #88): as ativas e as agendadas, Nova cobertura e Encerrar cobertura. */
export function CoveragesTab() {
    const { can } = usePermissions()
    const canManage = can("portfolios.coverage")
    const coverages = useCoverages()
    const sellers = usePortfolioSellers(canManage)
    const end = useEndCoverage()
    const [creating, setCreating] = useState(false)
    const [ending, setEnding] = useState<CoverageDto | null>(null)
    const state = coverages.isLoading ? "loading" : coverages.isError || !coverages.data ? "error" : coverages.data.length === 0 ? "empty" : "list"

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="coverages-title">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h2 id="coverages-title" className="text-sm font-semibold">
                        Coberturas
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">Durante a cobertura, os clientes do titular aparecem com “Provisório: {"{nome}"} até dd/mm”. Na data fim, tudo volta ao titular.</p>
                </div>
                {canManage && (
                    <Button type="button" size="sm" onClick={() => setCreating(true)}>
                        <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Nova cobertura
                    </Button>
                )}
            </div>
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state} {...fade} className="mt-3">
                    {state === "loading" && <Skeleton className="h-32 w-full" aria-label="Carregando as coberturas" />}
                    {state === "error" && <ErrorState title="Não foi possível carregar as coberturas" onRetry={() => void coverages.refetch()} />}
                    {state === "empty" && (
                        <EmptyState
                            icon={CalendarRange}
                            title="Nenhuma cobertura ativa ou agendada"
                            description="Cubra a carteira de quem entra de férias ou se afasta."
                            actionLabel={canManage ? "Nova cobertura" : undefined}
                            onAction={canManage ? () => setCreating(true) : undefined}
                        />
                    )}
                    {state === "list" && (
                        <motion.ul className="divide-y">
                            <AnimatePresence initial={false}>
                                {coverages.data!.map((coverage) => (
                                    <CoverageRow key={coverage.id} coverage={coverage} canManage={canManage} onEnd={setEnding} />
                                ))}
                            </AnimatePresence>
                        </motion.ul>
                    )}
                </motion.div>
            </AnimatePresence>
            {canManage && <CoverageDialog open={creating} onOpenChange={setCreating} sellers={sellers.data ?? []} />}
            <ConfirmDialog
                open={ending !== null}
                onOpenChange={(open) => !open && setEnding(null)}
                title={ending?.situacao === "agendada" ? "Cancelar a cobertura?" : "Encerrar a cobertura?"}
                description={ending ? (ending.situacao === "agendada" ? `${ending.provisorioNome} não vai mais cobrir ${ending.titularNome}.` : `Os clientes e as conversas voltam agora para ${ending.titularNome}.`) : undefined}
                confirmLabel={ending?.situacao === "agendada" ? "Cancelar cobertura" : "Encerrar cobertura"}
                cancelLabel="Voltar"
                variant="destructive"
                pending={end.isPending}
                onConfirm={() => {
                    if (!ending) return
                    end.mutate(ending)
                    setEnding(null)
                }}
            />
        </section>
    )
}
