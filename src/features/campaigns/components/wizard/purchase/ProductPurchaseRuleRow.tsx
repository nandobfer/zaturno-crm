"use client"

import { useId } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { IconButton } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { OptionTabs } from "@/components/crm/option-tabs"
import { PURCHASE_RULE_PERIODS, PURCHASE_RULE_TYPE_LABEL, PURCHASE_RULE_TYPES, type PurchaseRulePeriod, type PurchaseRuleType } from "@/features/purchase-history/utils/purchase-rules"
import type { PurchaseRuleInput } from "../../../schemas"
import { RuleProductsField } from "./RuleProductsField"
import { RuleCategoriesField } from "./RuleCategoriesField"

const TYPE_OPTIONS = PURCHASE_RULE_TYPES.map((tipo) => ({ value: tipo, label: PURCHASE_RULE_TYPE_LABEL[tipo] }))
const PERIOD_OPTIONS = PURCHASE_RULE_PERIODS.map((meses) => ({ value: String(meses) as `${PurchaseRulePeriod}`, label: `${meses} meses` }))
const PRODUCT_MODE_OPTIONS = [
    { value: "campanha", label: "Produtos da campanha" },
    { value: "escolher", label: "Produtos" },
    { value: "categorias", label: "Categorias" },
] as const
type ProductMode = (typeof PRODUCT_MODE_OPTIONS)[number]["value"]

const modeOf = (produtos: PurchaseRuleInput["produtos"]): ProductMode => ("atalho" in produtos ? "campanha" : "categorias" in produtos ? "categorias" : "escolher")
const emptyFor = (mode: ProductMode): PurchaseRuleInput["produtos"] => (mode === "campanha" ? { atalho: "campanha" } : mode === "categorias" ? { categorias: [] } : { productIds: [] })

interface ProductPurchaseRuleRowProps {
    index: number
    rule: PurchaseRuleInput
    onChange: (rule: PurchaseRuleInput) => void
    onRemove: () => void
    disabled?: boolean
    /** Remover continua possível com a regra travada (histórico indisponível). */
    canRemove?: boolean
}

/** Uma regra do filtro "Compra de produtos": Comprou/Não comprou, produtos ou categorias (#197), período e (em Comprou) a mínima. */
export function ProductPurchaseRuleRow({ index, rule, onChange, onRemove, disabled, canRemove = !disabled }: ProductPurchaseRuleRowProps) {
    const reduce = useReducedMotion()
    const id = useId()
    const mode = modeOf(rule.produtos)
    const setTipo = (tipo: PurchaseRuleType) => onChange({ ...rule, tipo, quantidadeMinima: tipo === "comprou" ? rule.quantidadeMinima : null })

    return (
        <div className="space-y-3 rounded-md border p-3" aria-label={`Regra ${index + 1}`} role="group">
            <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Regra {index + 1}</span>
                {canRemove && (
                    <IconButton icon="trash-2" size="sm" label={`Remover a regra ${index + 1}`} onClick={onRemove} />
                )}
            </div>
            <OptionTabs aria-label={`Tipo da regra ${index + 1}`} options={TYPE_OPTIONS} value={rule.tipo} onChange={setTipo} disabled={disabled} className="w-full" />
            <div className="space-y-1.5">
                <span className="text-xs text-muted-foreground" id={`${id}-produtos`}>
                    O que o cliente comprou
                </span>
                <OptionTabs
                    aria-labelledby={`${id}-produtos`}
                    options={PRODUCT_MODE_OPTIONS}
                    value={mode}
                    onChange={(next) => onChange({ ...rule, produtos: emptyFor(next) })}
                    disabled={disabled}
                    className="w-full"
                />
                {mode === "campanha" ? (
                    <p className="text-xs text-muted-foreground">Os produtos avulsos ou os itens da oferta da campanha, sempre os atuais. Campanha sem produtos não tem compra para comparar.</p>
                ) : mode === "categorias" ? (
                    <RuleCategoriesField label={`Categorias da regra ${index + 1}`} value={"categorias" in rule.produtos ? rule.produtos.categorias : []} onChange={(categorias) => onChange({ ...rule, produtos: { categorias } })} disabled={disabled} />
                ) : (
                    <RuleProductsField label={`Produtos da regra ${index + 1}`} value={"productIds" in rule.produtos ? rule.produtos.productIds : []} onChange={(productIds) => onChange({ ...rule, produtos: { productIds } })} disabled={disabled} />
                )}
            </div>
            <div className="space-y-1.5">
                <span className="text-xs text-muted-foreground" id={`${id}-periodo`}>
                    Período
                </span>
                <OptionTabs aria-labelledby={`${id}-periodo`} options={PERIOD_OPTIONS} value={String(rule.periodoMeses) as `${PurchaseRulePeriod}`} onChange={(next) => onChange({ ...rule, periodoMeses: Number(next) as PurchaseRulePeriod })} disabled={disabled} className="w-full" />
            </div>
            <AnimatePresence initial={false}>
                {rule.tipo === "comprou" && (
                    <motion.div key="minima" initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="space-y-1.5 overflow-hidden">
                        <TextField
                            id={`${id}-minima`}
                            label={mode === "categorias" ? "Quantidade mínima na categoria" : "Quantidade mínima (opcional)"}
                            type="number"
                            min={0}
                            step="any"
                            placeholder={mode === "categorias" ? "Opcional" : "Qualquer quantidade"}
                            value={rule.quantidadeMinima ?? ""}
                            disabled={disabled}
                            onChange={(event) => {
                                const next = event.target.value === "" ? null : Number(event.target.value)
                                onChange({ ...rule, quantidadeMinima: next !== null && Number.isFinite(next) && next > 0 ? next : null })
                            }}
                        />
                        <p className="text-xs text-muted-foreground">{mode === "categorias" ? "Soma de todos os produtos da categoria no período." : "Basta um dos produtos atingir a quantidade sozinho no período."}</p>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
