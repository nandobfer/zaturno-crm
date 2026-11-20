"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Scale } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { Badge } from "@/components/ui/badge"
import { JEV_BAND_LABELS, type JevBand } from "@/lib/ai/jev-decisions"
import type { JevTrace } from "../../engine/types"
import { SimulatorBlock } from "./SimulatorBlock"
import { FieldMessage } from "@/components/crm/field"

const BAND_VARIANTS: Record<JevBand, "success" | "secondary" | "warning"> = { sim: "success", nao: "secondary", incerto: "warning" }

/** Decisões do JEV no turno simulado: versão, o que foi aplicado e cada pergunta com a faixa. */
export function JevDecisionsBlock({ jev }: { jev: JevTrace }) {
    return (
        <SimulatorBlock icon={Scale} title="Decisões do JEV">
            <p className="text-sm font-medium">{jev.aplicado}</p>
            {jev.modelo && <p className="font-mono text-[11px] text-muted-foreground">{jev.modelo}</p>}
            <FieldMessage message={jev.falha} />
            {jev.respostas.length > 0 && (
                <ul className="space-y-1 text-sm" aria-label="Perguntas ao JEV">
                    <AnimatePresence initial={false}>
                        {jev.respostas.map((item) => (
                            <motion.li key={item.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-center justify-between gap-2">
                                <span className="min-w-0 truncate">{item.rotulo}</span>
                                <span className="flex shrink-0 items-center gap-1.5">
                                    <span className="text-xs tabular-nums text-muted-foreground">{Math.round(item.valor * 100)}%</span>
                                    <Badge variant={BAND_VARIANTS[item.faixa]} data-faixa={item.faixa}>
                                        {JEV_BAND_LABELS[item.faixa]}
                                    </Badge>
                                </span>
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </ul>
            )}
        </SimulatorBlock>
    )
}
