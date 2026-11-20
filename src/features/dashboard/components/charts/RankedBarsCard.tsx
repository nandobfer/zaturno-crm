"use client"

import { useMemo, useState } from "react"
import { motion } from "framer-motion"
import { Maximize2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import type { ValueFormat } from "../../utils/format"
import { Section, SectionEmpty } from "../TabContent"
import { BarsChart, type BarDatum } from "./BarsChart"

export const RANKED_PREVIEW = 8

export interface RankedItem {
    id: string
    label: string
    /** `null` = sem dado (vai para o fim, nunca conta como zero). */
    value: number | null
    hint?: string
}

/** Maior valor primeiro; sem dado no fim, em ordem alfabética. */
export function rankItems(items: readonly RankedItem[]): RankedItem[] {
    return [...items].sort((a, b) => {
        if (a.value === null || b.value === null) return a.value === b.value ? a.label.localeCompare(b.label, "pt-BR") : a.value === null ? 1 : -1
        return b.value - a.value || a.label.localeCompare(b.label, "pt-BR")
    })
}

interface RankedBarsCardProps {
    title: string
    description?: string
    info?: string
    className?: string
    items: RankedItem[]
    /** Nome da série (tooltip). */
    seriesLabel: string
    format?: ValueFormat
    empty: string
    footer?: (datum: BarDatum) => string | null
}

/**
 * Barras deitadas ordenadas por valor: o card mostra as 8 maiores e "Ver todas" abre o gráfico
 * completo num diálogo (rolagem interna) — listas longas (filiais) não esticam a tela.
 */
export function RankedBarsCard({ title, description, info, className, items, seriesLabel, format = "number", empty, footer }: RankedBarsCardProps) {
    const [open, setOpen] = useState(false)
    const { isVisible, panelProps } = useDialogPresence(open)
    const ranked = useMemo(() => rankItems(items), [items])
    const toData = (list: RankedItem[]): BarDatum[] => list.map((item) => ({ id: item.id, label: item.label, values: { valor: item.value }, hint: item.hint }))
    const chart = (list: RankedItem[], label: string) => <BarsChart label={label} orientation="bars" format={format} showValues series={[{ key: "valor", label: seriesLabel }]} data={toData(list)} footer={footer} />
    const more = ranked.length > RANKED_PREVIEW

    return (
        <Section
            title={title}
            description={more ? `${description ? `${description} · ` : ""}${RANKED_PREVIEW} maiores de ${ranked.length}` : description}
            info={info}
            className={className}
            action={
                more ? (
                    <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => setOpen(true)}>
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden /> Ver todas ({ranked.length})
                    </Button>
                ) : undefined
            }
        >
            {ranked.length ? chart(ranked.slice(0, RANKED_PREVIEW), title) : <SectionEmpty>{empty}</SectionEmpty>}
            {isVisible && (
                <Dialog open={open} onOpenChange={setOpen}>
                    <DialogContent className="max-w-2xl overflow-hidden p-0">
                        <motion.div {...panelProps} className="flex max-h-[85vh] flex-col gap-4 p-6">
                            <DialogHeader>
                                <DialogTitle>{title}</DialogTitle>
                                <DialogDescription>
                                    {ranked.length} itens, do maior para o menor{description ? ` · ${description}` : ""}
                                </DialogDescription>
                            </DialogHeader>
                            <div className="relative max-h-[70vh] min-h-0 overflow-y-auto pr-1">{chart(ranked, `${title} (todas)`)}</div>
                        </motion.div>
                    </DialogContent>
                </Dialog>
            )}
        </Section>
    )
}
