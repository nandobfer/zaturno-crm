"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Info, Award } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { listItem } from "@/components/motion/presets"
import { INDICATION_DISABLED_MESSAGE, INDICATION_LABELS, NO_PRODUCT_HISTORY_MESSAGE } from "../../constants"
import type { AudienceClassificadorDto } from "../../types"
import { ClassificadorClassBadge } from "../ClassificadorBadges"

/**
 * Indicados do Agente Classificador no painel de público: "Indicados: {n}", o total por motivo e por classe
 * (números animados) e a amostra com o selo da classe e o motivo de cada cliente.
 */
export function IndicatedPanel({ data, hasProducts }: { data: AudienceClassificadorDto; hasProducts: boolean }) {
    return (
        <section aria-label="Indicados pelo Classificador" className="space-y-3 border-t pt-4" data-testid="indicated-panel">
            <h3 className="flex items-center justify-between gap-2 text-sm font-semibold">
                <span className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-primary" aria-hidden /> Indicados pelo Classificador
                </span>
                {hasProducts && (
                    <span>
                        Indicados: <AnimatedNumber value={data.indicados} className="font-mono tabular-nums text-primary" />
                    </span>
                )}
            </h3>
            {!hasProducts ? (
                <p className="text-xs text-muted-foreground">{INDICATION_DISABLED_MESSAGE}</p>
            ) : (
                <>
                    <AnimatePresence initial={false}>
                        {data.semHistoricoProdutos && (
                            <motion.p key="no-history" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="flex items-start gap-1.5 overflow-hidden text-xs text-warning">
                                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {NO_PRODUCT_HISTORY_MESSAGE}
                            </motion.p>
                        )}
                    </AnimatePresence>
                    <ul className="space-y-1 text-sm" aria-label="Indicados por motivo">
                        {data.porMotivo.map((row) => (
                            <li key={row.motivo} className="flex items-center justify-between gap-2">
                                <span className="text-muted-foreground">{INDICATION_LABELS[row.motivo]}</span>
                                <AnimatedNumber value={row.total} className="font-mono tabular-nums" />
                            </li>
                        ))}
                    </ul>
                    {data.porClasse.length > 0 && (
                        <ul className="flex flex-wrap gap-1.5" aria-label="Indicados por classe">
                            {data.porClasse.map((row) => (
                                <li key={row.id} className="flex items-center gap-1 text-xs">
                                    <ClassificadorClassBadge classe={{ nome: row.nome, cor: row.cor }} size="sm" />
                                    <AnimatedNumber value={row.total} className="font-mono tabular-nums" />
                                </li>
                            ))}
                        </ul>
                    )}
                    {data.amostra.length > 0 && (
                        <ul className="space-y-1.5" aria-label="Amostra dos indicados">
                            <AnimatePresence initial={false}>
                                {data.amostra.map((client) => (
                                    <motion.li key={client.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-center gap-2 text-xs">
                                        <span className="min-w-0 flex-1 truncate">{client.razaoSocial}</span>
                                        <ClassificadorClassBadge classe={client.classe} nota={client.nota} size="sm" />
                                        <span className="shrink-0 text-muted-foreground">{INDICATION_LABELS[client.motivo]}</span>
                                    </motion.li>
                                ))}
                            </AnimatePresence>
                        </ul>
                    )}
                </>
            )}
        </section>
    )
}
