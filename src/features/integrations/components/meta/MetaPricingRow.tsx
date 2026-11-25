"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ChevronDown } from "lucide-react"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Input } from "@/components/ui/input"
import { MoneyInput } from "@/components/crm/money-input"
import { formatFullDate } from "@/features/company-plan/utils/format"
import { formatPrice, SERVICE_FREE_TIER_ITEM } from "@/features/whatsapp/costs/constants"
import type { PricingRowDto } from "@/features/whatsapp/costs/types"
import { cn } from "@/lib/utils"

export interface PricingDraft {
    valor: number | null
    vigenteDesde: string
    changed: boolean
}

interface MetaPricingRowProps {
    row: PricingRowDto
    draft: PricingDraft
    readOnly: boolean
    onChange: (draft: PricingDraft) => void
}

const valueText = (row: Pick<PricingRowDto, "item">, valor: number | null) =>
    valor === null ? "Sem preço definido" : row.item === SERVICE_FREE_TIER_ITEM ? `${valor.toLocaleString("pt-BR")} mensagens` : formatPrice(valor)

/** Uma categoria de cobrança: valor que vale hoje, novo valor e "Vigência a partir de", com o histórico recolhível. */
export function MetaPricingRow({ row, draft, readOnly, onChange }: MetaPricingRowProps) {
    const [open, setOpen] = useState(false)
    const id = `preco-${row.item}`
    const isTier = row.item === SERVICE_FREE_TIER_ITEM
    const upcoming = new Set(row.proximas.map((entry) => `${entry.vigenteDesde}-${entry.criadoEm}`))
    const history = [...row.proximas, ...row.historico]
    return (
        <li className="flex flex-col gap-100 py-150" data-testid={`meta-price-${row.item}`}>
            <div className="flex flex-wrap items-center justify-between gap-100">
                <span className="text-body font-medium text-default">{row.rotulo}</span>
                {row.valor === null ? <Lozenge appearance="warning">Sem preço definido</Lozenge> : <span className="text-body-small tabular-nums text-subtle">{valueText(row, row.valor)}{row.vigenteDesde ? ` · desde ${formatFullDate(row.vigenteDesde)}` : ""}</span>}
            </div>
            {!readOnly && (
                <div className="grid grid-cols-1 gap-100 sm:grid-cols-2">
                    <label className="flex flex-col gap-050 text-body-small text-subtle" htmlFor={id}>
                        {isTier ? "Mensagens grátis por número/mês" : "Valor por mensagem (R$)"}
                        {isTier ? (
                            <Input id={id} type="number" inputMode="numeric" min={0} step={1} value={draft.valor ?? ""} onChange={(event) => onChange({ ...draft, valor: event.target.value === "" ? null : Math.max(0, Math.floor(Number(event.target.value))), changed: true })} />
                        ) : (
                            <MoneyInput id={id} allowEmpty decimals={4} value={draft.valor} onChange={(valor) => onChange({ ...draft, valor, changed: true })} />
                        )}
                    </label>
                    <label className="flex flex-col gap-050 text-body-small text-subtle" htmlFor={`${id}-vigencia`}>
                        Vigência a partir de
                        <Input id={`${id}-vigencia`} type="date" value={draft.vigenteDesde} onChange={(event) => onChange({ ...draft, vigenteDesde: event.target.value, changed: true })} />
                    </label>
                </div>
            )}
            {history.length > 0 && (
                <button type="button" className="flex items-center gap-050 self-start text-body-small text-subtle hover:text-default" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
                    <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} aria-hidden /> Histórico ({history.length})
                </button>
            )}
            <AnimatePresence initial={false}>
                {open && (
                    <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden text-body-small text-subtle">
                        {history.map((entry) => (
                            <li key={`${entry.vigenteDesde}-${entry.criadoEm}`} className="tabular-nums">
                                {formatFullDate(entry.vigenteDesde)}: {valueText(row, entry.valor)}
                                {upcoming.has(`${entry.vigenteDesde}-${entry.criadoEm}`) && " (próxima vigência)"}
                            </li>
                        ))}
                    </motion.ul>
                )}
            </AnimatePresence>
        </li>
    )
}
