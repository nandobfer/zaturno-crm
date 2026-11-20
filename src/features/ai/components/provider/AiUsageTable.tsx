"use client"

import { UsageValue } from "@/features/integrations/components/usage/UsageValue"
import { UsageCountCell, UsageTable, type UsageColumn } from "@/features/integrations/components/usage/UsageTable"
import { formatUsageCost, formatUsageTokens, type AiUsageMetrics, type AiUsageRow } from "../../usage"

const COLUMNS: readonly UsageColumn<AiUsageMetrics>[] = [
    { header: "Chamadas", cell: (row) => <UsageCountCell value={row.requests} failed={row.failedRequests} /> },
    { header: "Entrada", cell: (row) => <UsageValue value={row.inputTokens} format={formatUsageTokens} missing="—" /> },
    { header: "Saída", cell: (row) => <UsageValue value={row.outputTokens} format={formatUsageTokens} missing="—" /> },
    { header: "Total", cell: (row) => <UsageValue value={row.totalTokens} format={formatUsageTokens} missing="—" /> },
    { header: "Custo (USD)", cell: (row) => <UsageValue value={row.costUsd} format={formatUsageCost} missing="—" /> },
]

/** Tabela de consumo por uma dimensão (uso de IA ou empresa), com a linha de total. */
export function AiUsageTable({ title, dimension, rows, total }: { title: string; dimension: string; rows: readonly AiUsageRow[]; total: AiUsageMetrics }) {
    return <UsageTable title={title} dimension={dimension} rows={rows} total={total} columns={COLUMNS} />
}
