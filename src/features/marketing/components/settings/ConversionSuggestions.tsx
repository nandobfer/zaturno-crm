"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Lightbulb } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { FACT_LABELS } from "../../conversions/constants"
import type { ConversionEventsDto } from "../../conversions/types"

export type EventSuggestion = ConversionEventsDto["sugestoes"][number]

/** Sugestões opcionais: abrem o formulário preenchido; nada é criado sem salvar. */
export function ConversionSuggestions({ suggestions, onPick }: { suggestions: readonly EventSuggestion[]; onPick: (suggestion: EventSuggestion) => void }) {
    if (suggestions.length === 0) return null
    return (
        <Card icon={<Lightbulb />} title="Sugestões" description="Um ponto de partida: mude o nome e o acontecimento como preferir.">
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Sugestões de eventos">
                <AnimatePresence mode="popLayout" initial={false}>
                    {suggestions.map((item) => (
                        <motion.li key={item.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-center justify-between gap-3 rounded-lg border p-3">
                            <div className="min-w-0">
                                <p className="text-sm font-medium wrap-anywhere">{item.nome}</p>
                                <p className="text-xs text-muted-foreground">{FACT_LABELS[item.acontecimento]}</p>
                            </div>
                            <Button type="button" size="sm" aria-label={`Usar a sugestão ${item.nome}`} onClick={() => onPick(item)}>
                                Usar
                            </Button>
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
        </Card>
    )
}
