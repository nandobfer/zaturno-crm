"use client"

import { AnimatePresence, motion } from "framer-motion"
import { MessageSquareText, Wallet } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { guideTarget } from "@/features/guides/catalog/targets"
import { UsagePanel } from "@/features/integrations/components/usage/UsagePanel"
import { UsageTable, type UsageColumn } from "@/features/integrations/components/usage/UsageTable"
import { usageView, useUsageRange } from "@/features/integrations/components/usage/useUsageRange"
import { formatFullDate } from "@/features/company-plan/utils/format"
import { EMPTY_COSTS_TITLE, FREE_TIER_NOTE, formatBrl } from "@/features/whatsapp/costs/constants"
import { useWhatsAppCosts, useWhatsAppCostsRealtime, useWhatsAppRealCost } from "@/features/whatsapp/costs/hooks/useWhatsAppCosts"
import type { CostCategoryRowDto, CostOriginRowDto } from "@/features/whatsapp/costs/types"
import type { WhatsAppNumberDto } from "@/features/whatsapp/numbers/types"
import { CostLimitsCard } from "./CostLimitsCard"
import { CostNumberFilter } from "./CostNumberFilter"
import { CostReconciliationNote } from "./CostReconciliationNote"
import { CostTotals } from "./CostTotals"

interface NumberFilter {
    custoNumero: string
}
const NUMBER_DEFAULTS: NumberFilter = { custoNumero: "" }
const NUMBER_SCHEMA: UrlFilterSchema<NumberFilter> = { custoNumero: urlFilterCodecs.string() }

type OriginRow = Omit<CostOriginRowDto, "origem" | "rotulo">
type CategoryRow = Omit<CostCategoryRowDto, "chave" | "rotulo">

const count = (value: number) => value.toLocaleString("pt-BR")
const ORIGIN_COLUMNS: readonly UsageColumn<OriginRow>[] = [
    { header: "Mensagens cobráveis", cell: (row) => count(row.mensagens) },
    { header: "Gratuitas", cell: (row) => count(row.gratuitas) },
    { header: "Custo estimado", cell: (row) => formatBrl(row.custo) },
]
const ORIGIN_COLUMNS_PENDING: readonly UsageColumn<OriginRow>[] = [...ORIGIN_COLUMNS.slice(0, 2), { header: "A confirmar", cell: (row) => count(row.aConfirmar) }, ORIGIN_COLUMNS[2]!]
const CATEGORY_COLUMNS: readonly UsageColumn<CategoryRow>[] = [
    { header: "Mensagens", cell: (row) => count(row.mensagens) },
    { header: "Custo estimado", cell: (row) => formatBrl(row.custo) },
]

const sum = <T extends Record<K, number>, K extends keyof T>(rows: readonly T[], key: K) => rows.reduce((total, row) => total + row[key], 0)

/**
 * Configurações › WhatsApp › Custos (ZC-45): consumo da empresa no período filtrado, no molde das abas Consumo —
 * período e número na URL (número vazio = todos os cadastrados), custo estimado e "Custo real na Meta" lado a lado,
 * consumo por origem e por categoria, e os limites mensais (ciclo do plano).
 */
export function WhatsAppCostsTab({ numbers }: { numbers: readonly WhatsAppNumberDto[] }) {
    const { range, setRange, query, reset } = useUsageRange()
    const [filter, setFilter] = useUrlFilters(NUMBER_DEFAULTS, NUMBER_SCHEMA)
    const numero = numbers.some((item) => item.id === filter.custoNumero) ? filter.custoNumero : ""
    const costs = useWhatsAppCosts(query, numero)
    const real = useWhatsAppRealCost(query, numero)
    useWhatsAppCostsRealtime()
    const data = costs.data
    const empty = !data || data.estimado.cobraveis + data.estimado.gratuitas + data.estimado.aConfirmar === 0
    const selected = numbers.find((item) => item.id === numero)
    const startsBeforeRecords = data?.registroDesde && new Date(data.periodo.inicio) < new Date(data.registroDesde)

    return (
        <div className="flex flex-col gap-4">
            <UsagePanel
                title="Custos do WhatsApp"
                icon={Wallet}
                description="Estimativa pelos preços da integração Meta, ao lado do valor consultado na Meta."
                range={range}
                onRangeChange={setRange}
                onResetRange={reset}
                view={usageView(query, costs, false)}
                fetching={costs.isFetching || real.isFetching}
                onRefresh={() => {
                    void costs.refetch()
                    void real.refetch()
                }}
                error={costs.error}
                emptyTitle={EMPTY_COSTS_TITLE}
                filters={
                    <div {...guideTarget("whatsapp.custos.filtros")}>
                        <CostNumberFilter numbers={numbers} value={numero} onChange={(id) => setFilter({ custoNumero: id })} />
                    </div>
                }
            >
                {data && (
                    <div className="space-y-4">
                        <CostTotals estimado={data.estimado} real={{ data: real.data, loading: real.isLoading, error: real.isError, fetching: real.isFetching, onRetry: () => void real.refetch() }} />
                        <CostReconciliationNote real={real.data} />
                        {startsBeforeRecords && <p className="text-xs text-muted-foreground" role="note">O consumo estimado considera os envios a partir de {formatFullDate(data.registroDesde!)}.</p>}
                        <AnimatePresence mode="wait" initial={false}>
                            {empty ? (
                                <motion.div key="vazio" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                                    <EmptyState icon={MessageSquareText} title={EMPTY_COSTS_TITLE} description="Selecione outro período ou número para consultar o consumo." actionLabel="Último mês" onAction={reset} />
                                </motion.div>
                            ) : (
                                <motion.div key="tabelas" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
                                    <div {...guideTarget("whatsapp.custos.origens")}>
                                        <UsageTable
                                            title="Consumo por origem"
                                            dimension="Origem"
                                            rows={data.porOrigem.map((row) => ({ ...row, key: row.origem, label: row.rotulo }))}
                                            total={{ mensagens: sum(data.porOrigem, "mensagens"), gratuitas: sum(data.porOrigem, "gratuitas"), aConfirmar: sum(data.porOrigem, "aConfirmar"), custo: data.estimado.custo }}
                                            columns={data.estimado.aConfirmar > 0 ? ORIGIN_COLUMNS_PENDING : ORIGIN_COLUMNS}
                                        />
                                    </div>
                                    <UsageTable
                                        title="Consumo por categoria"
                                        dimension="Categoria"
                                        rows={data.porCategoria.map((row) => ({ ...row, key: row.chave, label: row.rotulo }))}
                                        total={{ mensagens: sum(data.porCategoria, "mensagens"), custo: data.estimado.custo }}
                                        columns={CATEGORY_COLUMNS}
                                    />
                                    <p className="text-xs text-muted-foreground">{FREE_TIER_NOTE}</p>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                )}
            </UsagePanel>
            {data && <CostLimitsCard overview={data.limites} canEdit={data.podeEditar} numero={selected ? { id: selected.id, titulo: selected.titulo } : null} />}
        </div>
    )
}
