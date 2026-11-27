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
import { formatUsageTokens, type AiUsageQuery } from "../../usage"
import { CostNotes } from "../costs/CostNotes"
import { CostValue } from "../costs/CostValue"
import { AiCreditsSummary } from "./AiCreditsSummary"
import { AiUsageTable } from "./AiUsageTable"
import { UsageKeySelect } from "./UsageKeySelect"

/** De onde vem o custo de tabela de cada provedor (ZC-63). */
const COST_SOURCE_NOTES: Record<AiProviderId, string> = {
    gemini: "Custo de tabela pelo catálogo de preços do models.dev.",
    openai: "Custo de tabela pelo catálogo de preços do models.dev (transcrição dedicada sem preço).",
    anthropic: "Custo de tabela pelo catálogo de preços do models.dev.",
    "opencode-go": "Custo de tabela informado pelo OpenCode Go em cada resposta (list_cost); o uso extra cobrado à parte soma ao efetivo.",
    deepseek: "Custo de tabela pela tabela oficial do DeepSeek, com pico e fora de pico pelo horário de início da chamada.",
    "command-code": "Custo de tabela pelo catálogo de preços do Command Code.",
    "vercel-gateway": "Custo de tabela informado pelo Vercel AI Gateway em cada chamada; chaves BYOK (custo 0) usam o catálogo do Gateway.",
    jev: "Custo de tabela pela tarifa do JEV: entrada US$ 0,042 por milhão de tokens; saída gratuita.",
}

export function costNote(provider: AiProviderId): string {
    return `${COST_SOURCE_NOTES[provider]} O custo efetivo segue o plano de cobrança da chave que respondeu.`
}

/**
 * Aba "Consumo" de um provedor de IA (portada do Smart Desk): período e chave de API na URL, totais
 * animados e consumo por uso de IA e por empresa, todos recortados pela chave escolhida, com o custo de tabela e o
 * custo efetivo em US$ e R$ (ZC-63) e o resumo do plano da chave filtrada. Métricas não informadas aparecem como
 * tal — nunca viram zero.
 */
export function AiUsageCard({ provider }: { provider: AiProviderId }) {
    const { range, setRange, query: rangeQuery, reset } = useUsageRange()
    const keyFilter = useUsageKeyFilter(provider)
    const query = useMemo<AiUsageQuery | null>(() => (rangeQuery ? { ...rangeQuery, ...(keyFilter.queryKey ? { key: keyFilter.queryKey } : {}) } : null), [rangeQuery, keyFilter.queryKey])
    const usage = useAiUsage(provider, query)
    const data = usage.data
    const { name } = getAiProvider(provider)
    const cost = data?.total.cost ?? null

    return (
        <div className="space-y-4">
            {provider === "vercel-gateway" && <AiCreditsSummary provider={provider} />}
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
                        <AnimatePresence initial={false}>
                            {data.plan && (
                                <motion.div key="plan" role="note" data-slot="usage-plan" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }} className="rounded-lg border bg-muted/30 p-3 text-sm">
                                    <p className="font-medium">
                                        Plano da chave {data.plan.keyName}: {data.plan.summary}
                                    </p>
                                    {data.plan.notices.map((notice) => (
                                        <p key={notice} className="text-xs text-muted-foreground">
                                            {notice}
                                        </p>
                                    ))}
                                </motion.div>
                            )}
                        </AnimatePresence>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <UsageMetric index={0} label="Custo de tabela">
                                <CostValue usd={cost?.listUsd} brl={cost?.listBrl} partial={cost?.partial} estimated={cost?.estimated} />
                            </UsageMetric>
                            <UsageMetric index={1} label="Custo efetivo">
                                <CostValue usd={cost?.effectiveUsd} brl={cost?.effectiveBrl} partial={cost?.partial} />
                            </UsageMetric>
                            <UsageMetric index={2} label="Economia">
                                <CostValue usd={cost?.savingsUsd} brl={cost?.savingsBrl} partial={cost?.partial} />
                            </UsageMetric>
                            <UsageMetric index={3} label="Tokens totais">
                                <UsageValue value={data.total.totalTokens} format={formatUsageTokens} />
                            </UsageMetric>
                            <UsageMetric index={4} label="Tokens de entrada conhecidos">
                                <UsageValue value={data.total.inputTokens} format={formatUsageTokens} />
                            </UsageMetric>
                            <UsageMetric index={5} label="Tokens de saída conhecidos">
                                <UsageValue value={data.total.outputTokens} format={formatUsageTokens} />
                            </UsageMetric>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            {data.total.requests.toLocaleString("pt-BR")} chamada(s) · {data.total.failedRequests.toLocaleString("pt-BR")} falha(s) na requisição
                        </p>
                        <AiUsageTable title="Consumo por uso de IA" dimension="Uso de IA" rows={data.features} total={data.total} />
                        <AiUsageTable title="Consumo por empresa" dimension="Empresa" rows={data.companies} total={data.total} />
                        <AnimatePresence initial={false}>
                            {data.total.missingTokenRequests > 0 && (
                                <motion.p key="partial" role="note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-xs text-muted-foreground">
                                    Totais parciais: {data.total.missingTokenRequests} registro(s) sem tokens totais. Métricas desconhecidas não são consideradas zero.
                                </motion.p>
                            )}
                        </AnimatePresence>
                        <CostNotes cost={cost} />
                    </div>
                )}
            </UsagePanel>
        </div>
    )
}
