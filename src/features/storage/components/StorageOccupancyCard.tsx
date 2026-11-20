"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Database } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { cardMotion } from "@/features/integrations/components/detail/draft"
import { RefreshButton } from "@/features/integrations/components/usage/RefreshButton"
import { UsageMetric } from "@/features/integrations/components/usage/UsageMetric"
import { UsageTable, type UsageColumn } from "@/features/integrations/components/usage/UsageTable"
import { UsageValue } from "@/features/integrations/components/usage/UsageValue"
import { formatUsageCount } from "@/features/integrations/usage-range"
import { apiErrorMessage } from "@/lib/api"
import { useStorageOccupancy } from "../hooks/useStorageUsage"
import { formatBytes, type StorageOccupancyMetrics } from "../usage"

const COLUMNS: readonly UsageColumn<StorageOccupancyMetrics>[] = [
    { header: "Arquivos", cell: (row) => <UsageValue value={row.objects} format={formatUsageCount} /> },
    { header: "Espaço ocupado", cell: (row) => <UsageValue value={row.bytes} format={formatBytes} /> },
]

/** Espaço ocupado agora no bucket (listagem sob demanda), por recurso e por empresa. Não depende do período. */
export function StorageOccupancyCard() {
    const reducedMotion = useReducedMotion()
    const occupancy = useStorageOccupancy()
    const data = occupancy.data
    const view = occupancy.isLoading ? "loading" : occupancy.isError ? "error" : !data?.total.objects ? "empty" : "data"
    const recalculate = () => void occupancy.refetch()

    return (
        <motion.div {...cardMotion}>
            <Card
                icon={<Database />}
                title="Espaço ocupado agora"
                description="Retrato atual do bucket, calculado listando os arquivos. Não depende do período."
                actions={<RefreshButton fetching={occupancy.isFetching} onClick={recalculate} label="Recalcular" />}
            >
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={view} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0 : 0.15 }}>
                        {view === "loading" && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="status" aria-label="Calculando espaço ocupado">
                                <Skeleton shape="rect" height="6rem" />
                                <Skeleton shape="rect" height="6rem" />
                            </div>
                        )}
                        {view === "error" && <ErrorState title="Não foi possível calcular o espaço ocupado" description={apiErrorMessage(occupancy.error, "Tente novamente.")} onRetry={recalculate} />}
                        {view === "empty" && <EmptyState icon={Database} title="Nenhum arquivo no storage" description="Os arquivos gravados pelo CRM aparecem aqui." actionLabel="Recalcular" onAction={recalculate} />}
                        {view === "data" && data && (
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <UsageMetric index={0} label="Arquivos"><UsageValue value={data.total.objects} format={formatUsageCount} /></UsageMetric>
                                    <UsageMetric index={1} label="Espaço ocupado"><UsageValue value={data.total.bytes} format={formatBytes} /></UsageMetric>
                                </div>
                                <p className="text-body-small text-subtlest">Calculado em {format(new Date(data.calculadoEm), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}</p>
                                <UsageTable title="Espaço por recurso" dimension="Recurso" rows={data.resources} total={data.total} columns={COLUMNS} />
                                <UsageTable title="Espaço por empresa" dimension="Empresa" rows={data.companies} total={data.total} columns={COLUMNS} />
                                <AnimatePresence initial={false}>
                                    {data.parcial && (
                                        <motion.p key="partial" role="note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-body-small text-subtlest">
                                            Resultado parcial: a listagem parou no limite de arquivos ou de tempo. Os números mostram só a parte listada.
                                        </motion.p>
                                    )}
                                </AnimatePresence>
                            </div>
                        )}
                    </motion.div>
                </AnimatePresence>
            </Card>
        </motion.div>
    )
}
