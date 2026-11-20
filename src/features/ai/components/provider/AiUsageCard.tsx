"use client"

import { AnimatePresence, motion } from "framer-motion"
import { UsageMetric } from "@/features/integrations/components/usage/UsageMetric"
import { UsagePanel } from "@/features/integrations/components/usage/UsagePanel"
import { UsageValue } from "@/features/integrations/components/usage/UsageValue"
import { usageView, useUsageRange } from "@/features/integrations/components/usage/useUsageRange"
import { getAiProvider, type AiProviderId } from "@/lib/ai/providers"
import { AI_USAGE_RETENTION_DAYS } from "@/lib/ai/usage-events"
import { useMemo } from "react"
import { useAiUsage } from "../../hooks/useAiUsage"
import { useUsageKeyFilter } from "../../hooks/useUsageKeyFilter"
import { formatUsageCost, formatUsageTokens, type AiUsageQuery } from "../../usage"
import { AiUsageTable } from "./AiUsageTable"
import { UsageKeySelect } from "./UsageKeySelect"

function costNote(provider: AiProviderId): string {
    return provider === "jev"
        ? "Entrada: US$ 0,042 por milhão de tokens; saída gratuita."
        : "O provedor não informa custo: só os tokens são medidos."
}

/**
 * Aba "Consumo" de um provedor de IA (portada do Smart Desk): período e chave de API na URL, totais
 * animados e consumo por uso de IA e por empresa, todos recortados pela chave escolhida. Métricas não
 * informadas aparecem como tal — nunca viram zero.
 */
export function AiUsageCard({ provider }: { provider: AiProviderId }) {
    const { range, setRange, query: rangeQuery, reset } = useUsageRange()
    const keyFilter = useUsageKeyFilter(provider)
    const query = useMemo<AiUsageQuery | null>(() => (rangeQuery ? { ...rangeQuery, ...(keyFilter.queryKey ? { key: keyFilter.queryKey } : {}) } : null), [rangeQuery, keyFilter.queryKey])
    const usage = useAiUsage(provider, query)
    const data = usage.data
    const name = getAiProvider(provider).name

    return (
        <UsagePanel
            title={`Consumo do ${name}`}
            description={`Registros retidos por ${AI_USAGE_RETENTION_DAYS} dias. ${costNote(provider)}`}
            range={range}
            onRangeChange={setRange}
            onResetRange={reset}
            view={usageView(query, usage, !data?.total.requests)}
            fetching={usage.isFetching}
            onRefresh={() => void usage.refetch()}
            error={usage.error}
            emptyTitle={`Nenhum uso do ${name} neste período`}
            emptyDescription="Selecione outro período ou outra chave para consultar o consumo."
            filters={<UsageKeySelect value={keyFilter.value} options={keyFilter.options} onChange={keyFilter.setValue} loading={keyFilter.loading} />}
        >
            {data && (
                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <UsageMetric index={0} label="Tokens totais"><UsageValue value={data.total.totalTokens} format={formatUsageTokens} /></UsageMetric>
                        <UsageMetric index={1} label="Custo acumulado (USD)"><UsageValue value={data.total.costUsd} format={formatUsageCost} /></UsageMetric>
                        <UsageMetric index={2} label="Tokens de entrada conhecidos"><UsageValue value={data.total.inputTokens} format={formatUsageTokens} /></UsageMetric>
                        <UsageMetric index={3} label="Tokens de saída conhecidos"><UsageValue value={data.total.outputTokens} format={formatUsageTokens} /></UsageMetric>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        {data.total.requests.toLocaleString("pt-BR")} chamada(s) · {data.total.failedRequests.toLocaleString("pt-BR")} falha(s) na requisição
                    </p>
                    <AiUsageTable title="Consumo por uso de IA" dimension="Uso de IA" rows={data.features} total={data.total} />
                    <AiUsageTable title="Consumo por empresa" dimension="Empresa" rows={data.companies} total={data.total} />
                    <AnimatePresence initial={false}>
                        {(data.total.missingTokenRequests > 0 || (provider === "jev" && data.total.missingCostRequests > 0)) && (
                            <motion.p key="partial" role="note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-xs text-muted-foreground">
                                Totais parciais: {data.total.missingTokenRequests} registro(s) sem tokens totais
                                {provider === "jev" ? ` e ${data.total.missingCostRequests} sem custo` : ""}. Métricas desconhecidas não são consideradas zero.
                            </motion.p>
                        )}
                    </AnimatePresence>
                </div>
            )}
        </UsagePanel>
    )
}
