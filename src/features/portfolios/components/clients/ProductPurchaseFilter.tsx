"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { OptionTabs } from "@/components/crm/option-tabs"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"
import { RuleProductsField } from "@/features/campaigns/components/wizard/purchase/RuleProductsField"
import { guideTarget } from "@/features/guides/catalog/targets"
import { PURCHASE_RULE_PERIODS } from "@/features/purchase-history/utils/purchase-rules"

const PERIODS = PURCHASE_RULE_PERIODS.map((meses) => ({ value: String(meses), label: `${meses} meses` }))

interface ProductPurchaseFilterProps {
    produtos: string[]
    meses: string
    onChange: (next: { produtos: string[]; meses: string }) => void
    /** Histórico de compras fora do ar (sem fonte ou sem dados): o filtro fica desligado com o motivo. */
    disabledReason: string | null
}

/**
 * "Comprou o produto" da tela Carteiras: os produtos do catálogo (qualquer um vale), como no filtro de compra da
 * campanha, e o período em meses, que aparece depois do primeiro produto.
 */
export function ProductPurchaseFilter({ produtos, meses, onChange, disabledReason }: ProductPurchaseFilterProps) {
    const reduce = useReducedMotion()
    return (
        <FilterGroup label="Comprou o produto" className="min-w-[260px] flex-1" {...guideTarget("carteiras.clientes.comprou-produto")}>
            <RuleProductsField label="Produtos do filtro Comprou o produto" value={produtos} onChange={(next) => onChange({ produtos: next, meses })} disabled={Boolean(disabledReason)} hint={disabledReason} />
            <AnimatePresence initial={false}>
                {produtos.length > 0 && (
                    <motion.div initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }} transition={{ duration: 0.18 }}>
                        <OptionTabs aria-label="Período do filtro Comprou o produto" options={PERIODS} value={meses} onChange={(value) => onChange({ produtos, meses: value })} size="xs" className="w-full" />
                    </motion.div>
                )}
            </AnimatePresence>
        </FilterGroup>
    )
}
