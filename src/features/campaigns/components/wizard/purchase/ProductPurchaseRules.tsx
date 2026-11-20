"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Info } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { PURCHASE_RULES_MAX } from "@/features/purchase-history/utils/purchase-rules"
import type { PurchaseRuleInput } from "../../../schemas"
import type { PurchaseHistoryStatusDto } from "../../../types"
import { ProductPurchaseRuleRow } from "./ProductPurchaseRuleRow"

interface ProductPurchaseRulesProps {
    value: PurchaseRuleInput[] | undefined
    onChange: (rules: PurchaseRuleInput[] | undefined) => void
    /** Histórico de compras da empresa (`undefined` = ainda não se sabe). */
    historico?: PurchaseHistoryStatusDto
    disabled?: boolean
}

const NEW_RULE: PurchaseRuleInput = { tipo: "comprou", produtos: { atalho: "campanha" }, periodoMeses: 12, quantidadeMinima: null }

/**
 * Filtro "Compra de produtos" do segmento (issue #125): várias regras, todas valem (E), com as
 * compras das filiais do segmento. Sem histórico de compras na empresa, fica desabilitado com o motivo
 * (regras já gravadas aparecem e podem ser removidas; o cálculo do público as ignora).
 */
export function ProductPurchaseRules({ value, onChange, historico, disabled }: ProductPurchaseRulesProps) {
    const reduce = useReducedMotion()
    const rules = value ?? []
    const unavailable = historico && !historico.disponivel ? historico.motivo : null
    const set = (next: PurchaseRuleInput[]) => onChange(next.length ? next : undefined)

    return (
        <div className="space-y-2">
            <span className="text-sm font-medium leading-none" id="segment-product-purchases">
                Compra de produtos
            </span>
            <AnimatePresence initial={false}>
                {unavailable && (
                    <motion.p key="indisponivel" initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="flex items-start gap-1.5 overflow-hidden text-xs text-muted-foreground" role="status">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                        Indisponível: {unavailable}
                    </motion.p>
                )}
            </AnimatePresence>
            <ul className="space-y-2" aria-labelledby="segment-product-purchases">
                <AnimatePresence initial={false}>
                    {rules.map((rule, index) => (
                        <motion.li key={index} initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                            <ProductPurchaseRuleRow
                                index={index}
                                rule={rule}
                                disabled={disabled || Boolean(unavailable)}
                                canRemove={!disabled}
                                onChange={(next) => set(rules.map((item, position) => (position === index ? next : item)))}
                                onRemove={() => set(rules.filter((_, position) => position !== index))}
                            />
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
            {!disabled && (
                <Button size="sm" fullWidth iconBefore="plus" disabled={Boolean(unavailable) || rules.length >= PURCHASE_RULES_MAX} onClick={() => set([...rules, NEW_RULE])}>
                    {rules.length >= PURCHASE_RULES_MAX ? `Máximo de ${PURCHASE_RULES_MAX} regras` : "Adicionar regra de compra"}
                </Button>
            )}
            <p className="text-xs text-muted-foreground">Comprou ou não comprou os produtos no período, nas filiais do segmento. Com várias regras, o cliente precisa atender a todas. “Não comprou” inclui quem não tem histórico.</p>
        </div>
    )
}
