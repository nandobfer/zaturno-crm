"use client"

import { ChipBadges } from "@/components/crm/removable-chip"
import { CustomFieldText } from "@/features/custom-fields/components/CustomFieldValueLink"
import type { CustomFieldDto, CustomFieldValue } from "@/features/custom-fields/types"
import { customFieldFullRow, customFieldOptions, formatCustomFieldValue } from "@/features/custom-fields/utils/format"
import { cn } from "@/lib/utils"
import type { LeadCardDto } from "../../types"
import { useLeadCardDisplay } from "./lead-card-display"

type CardFieldItem = { chave: string; rotulo: string; inteira: boolean; tipo: CustomFieldDto["tipo"]; value: CustomFieldValue | undefined } & ({ opcoes: string[]; text?: undefined } | { text: string; opcoes?: undefined })

/**
 * Campos personalizados do cliente com o uso "Card do funil" (ZC-46), na ordem da tela de campos:
 * todos os marcados, sem limite; campo sem valor some e, sem nenhum valor, o bloco inteiro some.
 * Lista e lista múltipla ocupam a linha inteira, com cada opção num badge (o mesmo chip da ficha, sem o
 * "X"), sem cortar o texto. Texto (URL, e-mail, observação) também ocupa a linha inteira e quebra as
 * linhas que precisar (ZC-56). Número, moeda, data e sim/não ficam na grade de 2 colunas, em uma linha,
 * com o valor completo no `title`. Quem ocupa a linha inteira é decidido só por `customFieldFullRow`; o
 * ramo de badges é escolhido por `customFieldOptions`. Texto cujo valor é um site vira link em nova guia
 * (ZC-68), sem abrir a ficha nem arrastar o card.
 */
export function LeadCardCustomFields({ card }: { card: LeadCardDto }) {
    const { fields } = useLeadCardDisplay()
    if (card.semCliente) return null
    const items = fields.flatMap((def): CardFieldItem[] => {
        const value = card.camposFunil?.[def.chave] ?? undefined
        const base = { chave: def.chave, rotulo: def.rotulo, inteira: customFieldFullRow(def.tipo), tipo: def.tipo, value }
        if (def.tipo === "lista" || def.tipo === "lista_multipla") {
            const opcoes = customFieldOptions(def, value)
            return opcoes ? [{ ...base, opcoes }] : []
        }
        const text = formatCustomFieldValue(def, value)
        return text ? [{ ...base, text }] : []
    })
    if (!items.length) return null
    return (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-md bg-muted/40 px-2 py-1.5" data-testid="lead-card-fields">
            {items.map((item) =>
                item.opcoes ? (
                    <div key={item.chave} className={cn("min-w-0 space-y-1", item.inteira && "col-span-2")}>
                        <dt className="truncate text-[10px] uppercase tracking-wide text-muted-foreground" title={item.rotulo}>
                            {item.rotulo}
                        </dt>
                        <dd>
                            <ChipBadges items={item.opcoes} aria-label={item.rotulo} />
                        </dd>
                    </div>
                ) : (
                    <div key={item.chave} className={cn("min-w-0", item.inteira && "col-span-2")}>
                        <dt className="truncate text-[10px] uppercase tracking-wide text-muted-foreground" title={item.rotulo}>
                            {item.rotulo}
                        </dt>
                        <dd className={cn("text-[11px] font-medium", item.inteira ? "whitespace-normal break-words" : "truncate")} title={item.text}>
                            <CustomFieldText def={item} value={item.value} text={item.text} className="break-all" />
                        </dd>
                    </div>
                ),
            )}
        </dl>
    )
}
