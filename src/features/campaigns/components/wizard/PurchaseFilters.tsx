"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { PURCHASE_STATUSES, PURCHASE_STATUS_LABELS, type PurchaseStatus } from "@/features/clients/constants"
import { cn } from "@/lib/utils"
import type { SegmentInput } from "../../schemas"
import type { PurchaseHistoryStatusDto, RevenueStatusDto } from "../../types"
import { ToggleChip, toggleIn } from "./ToggleChip"
import { ProductPurchaseRules } from "./purchase/ProductPurchaseRules"
import { ProductsBoughtFilter } from "./ProductsBoughtFilter"
import { purchaseFilterKinds } from "../../utils/purchase-filter-mode"
import { FrequencyFilter } from "./segment/FrequencyFilter"
import { NoPurchaseWarning } from "./segment/NoPurchaseWarning"
import { PurchasePeriodFilter } from "./segment/PurchasePeriodFilter"
import { RevenueFilter } from "./segment/RevenueFilter"
import { STATUS_DOT } from "./segment/status-dot"

type Filters = SegmentInput["filtros"]

interface PurchaseFiltersProps {
    value: Filters
    onChange: (patch: Partial<Filters>) => void
    /** Alguma regra da situação de compra tem a faixa "Em risco" (senão a opção não aparece). */
    riskBand: boolean
    /** Histórico de compras da empresa (filtro "Compra de produtos"); `undefined` = ainda não se sabe. */
    historicoCompras?: PurchaseHistoryStatusDto
    /** Clientes que cada opção da situação traria com os demais filtros (#197). */
    situacaoOpcoes?: Partial<Record<PurchaseStatus, number>>
    /** Prazos em uso, ex.: "ativo até 6 meses, inativo depois de 12 meses" (#197). */
    prazosSituacao?: string
    /** Faturamento de 12 meses da empresa (#197). */
    faturamento?: RevenueStatusDto
    /** Público pronto: o período fica relativo (atalho). */
    relativePeriod?: boolean
    disabled?: boolean
}

/**
 * Grupo "Compra" do segmento (#197): situação de compra (com a contagem de cada opção e os prazos do
 * cadastro), período de compra (e o aviso de combinação sem efeito), frequência média, faturamento de 12
 * meses e a compra de produtos — "Compra de produtos" pelo histórico da fonte de dados (issue #125) ou
 * "Comprou o produto" do Agente Classificador, conforme `purchaseFilterKinds`.
 */
export function PurchaseFilters({ value, onChange, riskBand, historicoCompras, situacaoOpcoes, prazosSituacao, faturamento, relativePeriod = false, disabled }: PurchaseFiltersProps) {
    const reduceMotion = useReducedMotion()
    const statuses = PURCHASE_STATUSES.filter((status) => riskBand || status !== "em_risco" || value.situacaoCompra?.includes(status))
    const kinds = purchaseFilterKinds(historicoCompras?.configurada ?? false, value)
    const withoutNoPurchase = () => {
        const next = (value.situacaoCompra ?? []).filter((status) => status !== "sem_compra")
        onChange({ situacaoCompra: next.length ? next : undefined })
    }

    return (
        <div className="space-y-5">
            <div className="space-y-2">
                <span className="text-sm font-medium leading-none" id="segment-purchase-status">
                    Situação de compra
                </span>
                <div className="flex flex-wrap gap-2" role="group" aria-labelledby="segment-purchase-status">
                    {statuses.map((status) => (
                        <ToggleChip
                            key={status}
                            active={(value.situacaoCompra ?? []).includes(status)}
                            disabled={disabled}
                            indicator={<span className={cn("h-2 w-2 rounded-full", STATUS_DOT[status])} aria-hidden />}
                            onToggle={() => {
                                const next = toggleIn(value.situacaoCompra, status)
                                onChange({ situacaoCompra: next.length ? next : undefined })
                            }}
                        >
                            {PURCHASE_STATUS_LABELS[status]}
                            {situacaoOpcoes && <span className="font-mono text-xs tabular-nums opacity-80">{(situacaoOpcoes[status] ?? 0).toLocaleString("pt-BR")}</span>}
                        </ToggleChip>
                    ))}
                </div>
                <p className="text-xs text-muted-foreground">{prazosSituacao ? `Pela última compra: ${prazosSituacao}. Os prazos vêm do cadastro de clientes.` : "Pela regra da situação de compra do cadastro de clientes (prazos da filial ou da empresa). Marque uma ou mais opções."}</p>
            </div>

            <div className="space-y-3">
                <PurchasePeriodFilter
                    value={value.periodoCompra}
                    onChange={(periodoCompra) => onChange({ periodoCompra })}
                    comprouEntreIndisponivel={historicoCompras && !historicoCompras.disponivel && value.periodoCompra?.modo !== "comprou_entre" ? (historicoCompras.motivo ?? "Sem histórico de compras.") : null}
                    relative={relativePeriod}
                    disabled={disabled}
                />
                <NoPurchaseWarning filtros={value} onRemove={withoutNoPurchase} disabled={disabled} />
            </div>

            <FrequencyFilter value={value.frequencia} onChange={(frequencia) => onChange({ frequencia })} disabled={disabled} />

            <AnimatePresence initial={false} mode="popLayout">
                {kinds.map((kind) => (
                    <motion.div key={kind} initial={reduceMotion ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduceMotion ? undefined : { opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                        {kind === "compraProdutos" ? (
                            <ProductPurchaseRules value={value.compraProdutos} onChange={(compraProdutos) => onChange({ compraProdutos })} historico={historicoCompras} disabled={disabled} />
                        ) : (
                            <ProductsBoughtFilter value={value.produtosComprados ?? null} onChange={(produtosComprados) => onChange({ produtosComprados })} disabled={disabled} />
                        )}
                    </motion.div>
                ))}
            </AnimatePresence>

            <RevenueFilter value={value.faturamento12m} onChange={(faturamento12m) => onChange({ faturamento12m })} indisponivel={faturamento && !faturamento.disponivel ? faturamento.motivo : null} disabled={disabled} />
        </div>
    )
}
