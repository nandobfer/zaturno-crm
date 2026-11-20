"use client"

import { AnimatePresence, motion } from "framer-motion"
import { HardDrive } from "lucide-react"
import { UsageMetric } from "@/features/integrations/components/usage/UsageMetric"
import { UsagePanel } from "@/features/integrations/components/usage/UsagePanel"
import { UsageCountCell, UsageTable, type UsageColumn } from "@/features/integrations/components/usage/UsageTable"
import { UsageValue } from "@/features/integrations/components/usage/UsageValue"
import { usageView, useUsageRange } from "@/features/integrations/components/usage/useUsageRange"
import { formatUsageCount } from "@/features/integrations/usage-range"
import { STORAGE_USAGE_RETENTION_DAYS } from "@/lib/storage/usage-events"
import { useStorageUsage } from "../hooks/useStorageUsage"
import { formatBytes, type StorageUsageMetrics } from "../usage"

const COLUMNS: readonly UsageColumn<StorageUsageMetrics>[] = [
    { header: "Operações", cell: (row) => <UsageCountCell value={row.requests} failed={row.failedRequests} /> },
    { header: "Gravações", cell: (row) => <UsageValue value={row.writes} format={formatUsageCount} /> },
    { header: "Acessos", cell: (row) => <UsageValue value={row.reads} format={formatUsageCount} /> },
    { header: "Volume gravado", cell: (row) => <UsageValue value={row.bytesWritten} format={formatBytes} missing="—" /> },
    { header: "Volume lido", cell: (row) => <UsageValue value={row.bytesRead} format={formatBytes} missing="—" /> },
]

/**
 * Consumo do Storage S3 no período (aba Consumo da integração): gravações (upload e URL de upload)
 * e acessos (leituras e URLs de leitura), por recurso e por empresa. Volume não informado nunca vira zero.
 */
export function StorageUsageCard() {
    const { range, setRange, query, reset } = useUsageRange()
    const usage = useStorageUsage(query)
    const data = usage.data
    const partial = data ? data.total.missingWriteBytes + data.total.missingReadBytes : 0

    return (
        <UsagePanel
            title="Consumo do Storage S3"
            icon={HardDrive}
            description={`Gravações e acessos feitos pelo CRM, retidos por ${STORAGE_USAGE_RETENTION_DAYS} dias. Downloads por URL assinada vão direto ao bucket: contam como acesso, sem volume medido.`}
            range={range}
            onRangeChange={setRange}
            onResetRange={reset}
            view={usageView(query, usage, !data?.total.requests)}
            fetching={usage.isFetching}
            onRefresh={() => void usage.refetch()}
            error={usage.error}
            emptyTitle="Nenhum uso do storage neste período"
        >
            {data && (
                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <UsageMetric index={0} label="Gravações"><UsageValue value={data.total.writes} format={formatUsageCount} /></UsageMetric>
                        <UsageMetric index={1} label="Acessos"><UsageValue value={data.total.reads} format={formatUsageCount} /></UsageMetric>
                        <UsageMetric index={2} label="Volume gravado conhecido"><UsageValue value={data.total.bytesWritten} format={formatBytes} /></UsageMetric>
                        <UsageMetric index={3} label="Volume lido conhecido"><UsageValue value={data.total.bytesRead} format={formatBytes} /></UsageMetric>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        {data.total.requests.toLocaleString("pt-BR")} operação(ões) · {data.total.failedRequests.toLocaleString("pt-BR")} falha(s)
                    </p>
                    <UsageTable title="Consumo por recurso" dimension="Recurso" rows={data.resources} total={data.total} columns={COLUMNS} />
                    <UsageTable title="Consumo por empresa" dimension="Empresa" rows={data.companies} total={data.total} columns={COLUMNS} />
                    <AnimatePresence initial={false}>
                        {partial > 0 && (
                            <motion.p key="partial" role="note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-xs text-muted-foreground">
                                Volumes parciais: {data.total.missingWriteBytes.toLocaleString("pt-BR")} gravação(ões) e {data.total.missingReadBytes.toLocaleString("pt-BR")} acesso(s) sem tamanho informado. Volumes desconhecidos não são considerados zero.
                            </motion.p>
                        )}
                    </AnimatePresence>
                </div>
            )}
        </UsagePanel>
    )
}
