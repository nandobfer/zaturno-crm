"use client"

import type { ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { BarChart3, type LucideIcon } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { PresetDateRangeFilter } from "@/components/crm/preset-date-range-filter"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { cardMotion } from "@/features/integrations/components/detail/draft"
import { apiErrorMessage } from "@/lib/api"
import { RefreshButton } from "./RefreshButton"
import type { UsageView } from "./useUsageRange"

interface UsagePanelProps {
    title: string
    /** Ícone do estado vazio (o título do Card do DS é só texto). */
    icon?: LucideIcon
    /** Nota abaixo do título (retenção, tarifa, o que é medido). */
    description: ReactNode
    range: { usageFrom: string; usageTo: string }
    onRangeChange: (range: { usageFrom: string; usageTo: string }) => void
    onResetRange: () => void
    view: UsageView
    fetching: boolean
    onRefresh: () => void
    error: unknown
    emptyTitle: string
    emptyDescription?: string
    /** Filtros extras ao lado do período (ex.: chave de API nos provedores de IA). */
    filters?: ReactNode
    /** Conteúdo do estado "data". */
    children: ReactNode
}

/**
 * Casco das abas "Consumo" das integrações (provedores de IA, Storage S3): título com "Atualizar",
 * período na URL e os estados período inválido, carregando, erro, vazio e dados, com troca animada.
 */
export function UsagePanel({ title, icon: Icon = BarChart3, description, range, onRangeChange, onResetRange, view, fetching, onRefresh, error, emptyTitle, emptyDescription = "Selecione outro período para consultar o consumo.", filters, children }: UsagePanelProps) {
    const reducedMotion = useReducedMotion()
    return (
        <motion.div {...cardMotion}>
            <Card icon={<Icon />} title={title} description={description} actions={<RefreshButton fetching={fetching} disabled={view === "invalid"} onClick={onRefresh} />}>
                {filters ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <FilterGroup label="Período">
                            <PresetDateRangeFilter startDate={range.usageFrom} endDate={range.usageTo} onChange={(next) => onRangeChange({ usageFrom: next.startDate, usageTo: next.endDate })} />
                        </FilterGroup>
                        {filters}
                    </div>
                ) : (
                    <FilterGroup label="Período">
                        <PresetDateRangeFilter startDate={range.usageFrom} endDate={range.usageTo} onChange={(next) => onRangeChange({ usageFrom: next.startDate, usageTo: next.endDate })} />
                    </FilterGroup>
                )}
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={view} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.15 }}>
                        {view === "invalid" && <ErrorState title="Período inválido" description="Selecione datas válidas, com início anterior ao fim." onRetry={onResetRange} />}
                        {view === "loading" && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="status" aria-label="Carregando consumo">
                                <Skeleton shape="rect" height="6rem" />
                                <Skeleton shape="rect" height="6rem" />
                            </div>
                        )}
                        {view === "error" && <ErrorState title="Não foi possível carregar o consumo" description={apiErrorMessage(error, "Tente novamente.")} onRetry={onRefresh} />}
                        {view === "empty" && <EmptyState icon={Icon} title={emptyTitle} description={emptyDescription} actionLabel="Último mês" onAction={onResetRange} />}
                        {view === "data" && children}
                    </motion.div>
                </AnimatePresence>
            </Card>
        </motion.div>
    )
}
