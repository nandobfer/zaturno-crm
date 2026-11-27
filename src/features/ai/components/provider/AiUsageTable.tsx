"use client"

import { UsageValue } from "@/features/integrations/components/usage/UsageValue"
import { UsageCountCell, UsageTable, type UsageColumn } from "@/features/integrations/components/usage/UsageTable"
import { formatUsageTokens, type AiUsageMetrics, type AiUsageRow } from "../../usage"
import { CostValue } from "../costs/CostValue"

const COLUMNS: readonly UsageColumn<AiUsageMetrics>[] = [
    { header: "Chamadas", cell: (row) => <UsageCountCell value={row.requests} failed={row.failedRequests} /> },
    { header: "Entrada", cell: (row) => <UsageValue value={row.inputTokens} format={formatUsageTokens} missing="—" /> },
    { header: "Saída", cell: (row) => <UsageValue value={row.outputTokens} format={formatUsageTokens} missing="—" /> },
    { header: "Total", cell: (row) => <UsageValue value={row.totalTokens} format={formatUsageTokens} missing="—" /> },
    { header: "Custo de tabela", cell: (row) => <CostValue usd={row.cost?.listUsd} brl={row.cost?.listBrl} partial={row.cost?.partial} estimated={row.cost?.estimated} /> },
    { header: "Custo efetivo", cell: (row) => <CostValue usd={row.cost?.effectiveUsd} brl={row.cost?.effectiveBrl} partial={row.cost?.partial} /> },
]

/** Tabela de consumo por uma dimensão (uso de IA ou empresa), com a linha de total e os custos de tabela e efetivo (ZC-63). */
export function AiUsageTable({ title, dimension, rows, total }: { title: string; dimension: string; rows: readonly AiUsageRow[]; total: AiUsageMetrics }) {
    return <UsageTable title={title} dimension={dimension} rows={rows} total={total} columns={COLUMNS} />
}
