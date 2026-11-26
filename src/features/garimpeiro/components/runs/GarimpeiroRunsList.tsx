"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion } from "framer-motion"
import { ChevronLeft, ChevronRight, History } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Select } from "@/components/zaturno/select"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { FORM_GRID } from "@/components/crm/form-grid"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { guideTarget } from "@/features/guides/catalog/targets"
import { RUN_STATUS_LABELS, RUN_STATUSES } from "../../constants"
import { useGarimpeiroRuns, useGarimpeiroRunsRealtime, type RunsScope } from "../../hooks/useGarimpeiroRuns"
import type { GarimpeiroRunDto } from "../../types"
import { RUNS_PAGE_SIZE } from "../../utils/runs-query"
import { DEFAULT_RUNS_FILTERS, pageOf, RUNS_FILTER_SCHEMA } from "../../utils/runs-filters"
import { formatDuration, RunResultBadge, RunStatusBadge } from "./RunBadges"
import { RunDetailDialog } from "./RunDetailDialog"

const ALL = "todas"

interface GarimpeiroRunsListProps {
    scope: { kind: "empresa"; slug: string } | { kind: "global" }
    /** Empresas do filtro (aba global); ausente = sem filtro por empresa. */
    companies?: Array<{ id: string; nome: string }>
    /** Alvo dos guias (só na tela da empresa). */
    guideId?: string
}

function RunRow({ run, global, onOpen }: { run: GarimpeiroRunDto; global: boolean; onOpen: () => void }) {
    return (
        <motion.li layout="position" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            <button type="button" onClick={onOpen} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-default p-3 text-left text-sm transition-colors hover:border-brand">
                <span className="min-w-36 tabular-nums text-subtle">{format(new Date(run.startedAt ?? run.queuedAt), "dd/MM/yyyy HH:mm", { locale: ptBR })}</span>
                {global && <span className="min-w-0 flex-1 truncate font-medium">{run.empresa?.nome ?? "Empresa removida"}</span>}
                <RunStatusBadge status={run.status} />
                {run.resultado && <RunResultBadge resultado={run.resultado} />}
                <span className="min-w-0 flex-1 truncate text-subtle max-sm:basis-full max-sm:whitespace-normal max-sm:break-words" data-testid="garimpeiro-run-summary">{run.entregue ? run.entregue.nome : (run.motivoRecusa ?? run.erro ?? run.resumo ?? "")}
                    {run.repeticoes > 0 && ` (repetida ${run.repeticoes}× nos ciclos seguintes)`}
                </span>
                <span className="tabular-nums text-subtle">{formatDuration(run.durationMs)}</span>
            </button>
        </motion.li>
    )
}

/**
 * Histórico de execuções do Agente Garimpeiro (ZC-50): o mesmo componente na aba da empresa (só a empresa) e na aba
 * global da IA (todas, com filtro por empresa). Filtros na URL, paginação, tempo real e o detalhe de cada execução.
 */
export function GarimpeiroRunsList({ scope, companies, guideId }: GarimpeiroRunsListProps) {
    const [filters, setFilters] = useUrlFilters(DEFAULT_RUNS_FILTERS, RUNS_FILTER_SCHEMA)
    const page = pageOf(filters)
    const runsScope: RunsScope = scope.kind === "empresa" ? scope : { kind: "global", empresa: filters.empresa || null }
    const query = useGarimpeiroRuns(runsScope, page, filters.status || null)
    useGarimpeiroRunsRealtime(runsScope)
    const [openId, setOpenId] = useState<string | null>(null)
    const total = query.data?.total ?? 0
    const pages = Math.max(1, Math.ceil(total / RUNS_PAGE_SIZE))
    const global = scope.kind === "global"

    return (
        <Card icon={<History />} title="Execuções" description="Cada execução avalia empresas na web e entrega no máximo uma. Recusadas não contam no plano." {...(guideId ? guideTarget(guideId) : {})}>
            <div className="space-y-4">
                <div className={FORM_GRID}>
                    <Select
                        label="Situação"
                        value={filters.status || ALL}
                        onValueChange={(value) => setFilters({ ...filters, status: value === ALL ? "" : (value as typeof filters.status), pagina: "" })}
                        options={[{ value: ALL, label: "Todas" }, ...RUN_STATUSES.map((status) => ({ value: status, label: RUN_STATUS_LABELS[status] }))]}
                        className={global && companies ? undefined : "sm:col-span-2"}
                    />
                    {global && companies && (
                        <Select
                            label="Empresa"
                            value={filters.empresa || ALL}
                            onValueChange={(value) => setFilters({ ...filters, empresa: value === ALL ? "" : value, pagina: "" })}
                            options={[{ value: ALL, label: "Todas as empresas" }, ...companies.map((company) => ({ value: company.id, label: company.nome }))]}
                        />
                    )}
                </div>
                {query.isLoading ? (
                    <Skeleton shape="rect" height="12rem" />
                ) : query.isError ? (
                    <ErrorState title="Não foi possível carregar as execuções" onRetry={() => void query.refetch()} />
                ) : !query.data?.items.length ? (
                    <EmptyState icon="clock" title="Nenhuma execução ainda" description="As execuções aparecem aqui a cada ciclo da rotina do Agente Garimpeiro." />
                ) : (
                    <ul className="space-y-2" data-testid="garimpeiro-runs">
                        <AnimatePresence initial={false}>
                            {query.data.items.map((run) => (
                                <RunRow key={run.id} run={run} global={global} onOpen={() => setOpenId(run.id)} />
                            ))}
                        </AnimatePresence>
                    </ul>
                )}
                {pages > 1 && (
                    <div className="flex items-center justify-end gap-2 text-sm">
                        <Button size="sm" disabled={page <= 1} onClick={() => setFilters({ ...filters, pagina: page - 1 > 1 ? String(page - 1) : "" })} aria-label="Página anterior">
                            <ChevronLeft className="size-4" aria-hidden />
                        </Button>
                        <span className="tabular-nums text-subtle">
                            {page} de {pages}
                        </span>
                        <Button size="sm" disabled={page >= pages} onClick={() => setFilters({ ...filters, pagina: String(page + 1) })} aria-label="Próxima página">
                            <ChevronRight className="size-4" aria-hidden />
                        </Button>
                    </div>
                )}
            </div>
            <RunDetailDialog scope={runsScope} runId={openId} onClose={() => setOpenId(null)} />
        </Card>
    )
}
