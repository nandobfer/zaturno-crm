"use client"

import { Fragment, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarClock, History, Pencil, Trash2, X } from "lucide-react"
import { IconAction } from "@/components/crm/icon-action"
import { Lozenge, type StatusAppearance } from "@/components/zaturno/lozenge"
import { cn } from "@/lib/utils"
import { brl } from "@/features/offers/components/shared/PriceTag"
import { ALL_UFS, conditionTotal } from "../../pricing"
import type { PaymentConditionDto, ProductPriceDto } from "../../types"
import { dayLabel, ufLabel, type PriceGroup } from "../../utils/price-groups"

const SITUATION: Record<ProductPriceDto["situacao"], { label: string; appearance: StatusAppearance }> = {
    vigente: { label: "Vigente", appearance: "success" },
    agendado: { label: "Agendado", appearance: "warning" },
    anterior: { label: "Anterior", appearance: "neutral" },
}

function PriceCell({ entry, condition, muted = false }: { entry: ProductPriceDto | null; condition: PaymentConditionDto; muted?: boolean }) {
    const valor = entry?.valores[condition.chave]
    if (typeof valor !== "number") return <td className="px-3 py-2 text-right text-muted-foreground">—</td>
    return (
        <td className={cn("px-3 py-2 text-right font-mono tabular-nums", muted && "text-muted-foreground")}>
            {brl(valor)}
            {condition.parcelas > 1 && condition.valorInformado === "parcela" && <span className="block text-[11px] text-muted-foreground">= {brl(conditionTotal(valor, condition))}</span>}
        </td>
    )
}

interface PriceGroupRowProps {
    group: PriceGroup
    /** Preço vigente de "Todas as UFs": é o que vale hoje numa UF que só tem preço agendado. */
    fallback: ProductPriceDto | null
    conditions: PaymentConditionDto[]
    readOnly: boolean
    busy: boolean
    onEdit: () => void
    onCancel: (entry: ProductPriceDto) => void
    onRemove: () => void
}

/**
 * Uma UF: na linha, o que vale HOJE (o vigente da UF; sem ele, o de Todas as UFs em cinza) e o selo
 * do próximo agendado; ao abrir "Histórico", os agendados (canceláveis) e os anteriores.
 */
export function PriceGroupRow({ group, fallback, conditions, readOnly, busy, onEdit, onCancel, onRemove }: PriceGroupRowProps) {
    const [open, setOpen] = useState(false)
    const shown = group.vigente ?? fallback
    const next = group.agendados[0]
    const history = [...group.agendados, ...group.anteriores]

    return (
        <Fragment>
            <tr className="border-t">
                <th scope="row" className="px-3 py-2 text-left align-top font-medium">
                    {ufLabel(group.uf)}
                    <span className="block text-[11px] font-normal text-muted-foreground">
                        {group.vigente ? `desde ${dayLabel(group.vigente.vigenteDesde)}` : "hoje vale o de Todas as UFs"}
                        {group.vigente?.importada && " · importado"}
                    </span>
                    {next && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded bg-warning px-1.5 py-0.5 text-[10px] font-medium text-warning">
                            <CalendarClock className="h-2.5 w-2.5" aria-hidden /> Novo preço em {dayLabel(next.vigenteDesde)}
                        </span>
                    )}
                </th>
                {conditions.map((condition) => (
                    <PriceCell key={condition.chave} entry={shown} condition={condition} muted={!group.vigente} />
                ))}
                <td className="px-2 py-2">
                    <div className="flex justify-end gap-1">
                        {!readOnly && <IconAction icon={Pencil} label={`Novo preço para ${ufLabel(group.uf)}`} onClick={onEdit} />}
                        {history.length > 0 && <IconAction icon={History} label={open ? "Fechar histórico" : "Histórico"} onClick={() => setOpen((value) => !value)} />}
                        {!readOnly && group.uf !== ALL_UFS && <IconAction icon={Trash2} label={`Remover ${group.uf}`} onClick={onRemove} />}
                    </div>
                </td>
            </tr>
            <AnimatePresence initial={false}>
                {open &&
                    history.map((entry) => (
                        <motion.tr key={`${entry.uf}-${entry.vigenteDesde}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="bg-muted/30 text-xs">
                            <td className="px-3 py-1.5 pl-6">
                                <Lozenge appearance={SITUATION[entry.situacao].appearance} className="mr-1.5">
                                    {SITUATION[entry.situacao].label}
                                </Lozenge>
                                {dayLabel(entry.vigenteDesde)}
                                {entry.importada && <span className="ml-1 text-muted-foreground">· importado</span>}
                            </td>
                            {conditions.map((condition) => (
                                <PriceCell key={condition.chave} entry={entry} condition={condition} />
                            ))}
                            <td className="px-2 py-1.5">
                                <div className="flex justify-end">{!readOnly && entry.situacao === "agendado" && <IconAction icon={X} label="Cancelar agendamento" onClick={() => onCancel(entry)} busy={busy} />}</div>
                            </td>
                        </motion.tr>
                    ))}
            </AnimatePresence>
        </Fragment>
    )
}
