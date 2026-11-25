"use client"

import { formatCustomFieldValue } from "@/features/custom-fields/utils/format"
import type { LeadCardDto } from "../../types"
import { useLeadCardDisplay } from "./lead-card-display"

/**
 * Campos personalizados do cliente com o uso "Card do funil" (ZC-46), na ordem da tela de campos:
 * todos os marcados, sem limite; campo sem valor some e, sem nenhum valor, o bloco inteiro some.
 * O valor longo fica em uma linha, com o texto completo no `title`.
 */
export function LeadCardCustomFields({ card }: { card: LeadCardDto }) {
    const { fields } = useLeadCardDisplay()
    if (card.semCliente) return null
    const items = fields.flatMap((def) => {
        const text = formatCustomFieldValue(def, card.camposFunil?.[def.chave] ?? undefined)
        return text ? [{ chave: def.chave, rotulo: def.rotulo, text }] : []
    })
    if (!items.length) return null
    return (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-md bg-muted/40 px-2 py-1.5" data-testid="lead-card-fields">
            {items.map((item) => (
                <div key={item.chave} className="min-w-0">
                    <dt className="truncate text-[10px] uppercase tracking-wide text-muted-foreground" title={item.rotulo}>
                        {item.rotulo}
                    </dt>
                    <dd className="truncate text-[11px] font-medium" title={item.text}>
                        {item.text}
                    </dd>
                </div>
            ))}
        </dl>
    )
}
