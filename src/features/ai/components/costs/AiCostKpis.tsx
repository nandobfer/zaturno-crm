"use client"

import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { UsageMetric } from "@/features/integrations/components/usage/UsageMetric"
import { guideTarget } from "@/features/guides/catalog/targets"
import { formatBrl, formatUsd } from "@/features/ai-billing/money"
import type { AiCostAgentDto } from "../../costs"

function Money({ usd, brl, partial }: { usd: number | null; brl: number | null; partial: boolean }) {
    if (usd === null) return <span className="text-subtle">—</span>
    return (
        <span className="inline-flex flex-col leading-tight">
            <span>
                <AnimatedNumber value={usd} formatter={formatUsd} />
                {partial ? <span className="text-subtle"> *</span> : null}
            </span>
            <span className="text-body-small font-normal text-subtle">{brl === null ? "R$ indisponível" : <AnimatedNumber value={brl} formatter={formatBrl} />}</span>
        </span>
    )
}

/** KPIs do painel de custos (ZC-63): tabela, efetivo, economia, chamadas e médias (números animados). */
export function AiCostKpis({ total }: { total: AiCostAgentDto }) {
    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" {...guideTarget("ia.custos.totais")}>
            <UsageMetric index={0} label="Custo de tabela">
                <Money usd={total.listUsd} brl={total.listBrl} partial={total.partial} />
            </UsageMetric>
            <UsageMetric index={1} label="Custo efetivo">
                <Money usd={total.effectiveUsd} brl={total.effectiveBrl} partial={total.partial} />
            </UsageMetric>
            <UsageMetric index={2} label="Economia">
                <Money usd={total.savingsUsd} brl={total.savingsBrl} partial={total.partial} />
            </UsageMetric>
            <UsageMetric index={3} label="Chamadas">
                <AnimatedNumber value={total.requests} />
                <span className="block text-body-small font-normal text-subtle">{total.failedRequests.toLocaleString("pt-BR")} falha(s)</span>
            </UsageMetric>
            <UsageMetric index={4} label="Média efetiva por chamada">
                <Money usd={total.perCall.effective.usd} brl={total.perCall.effective.brl} partial={total.partial} />
            </UsageMetric>
            <UsageMetric index={5} label={`Média efetiva por dia com uso (${total.activeDays})`}>
                <Money usd={total.perActiveDay.effective.usd} brl={total.perActiveDay.effective.brl} partial={total.partial} />
            </UsageMetric>
        </div>
    )
}
