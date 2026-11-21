"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Lozenge } from "@/components/zaturno/lozenge"
import type { LandingVersionSummary } from "@/features/landing/types"
import { formatLegalDateTime } from "@/features/legal/utils/format"

interface LandingHistoryListProps {
    historico: LandingVersionSummary[]
    vigente: number | null
    onView: (versao: number) => void
    /** Só para quem pode publicar. */
    onRestore?: (versao: number) => void
    restoring: number | null
}

/** Versões publicadas (da mais nova para a mais antiga), cada uma com "Ver" e, para quem publica, "Restaurar no rascunho". */
export function LandingHistoryList({ historico, vigente, onView, onRestore, restoring }: LandingHistoryListProps) {
    if (!historico.length) return <EmptyState size="sm" icon="file-text" title="Nenhuma versão publicada" description="A página de apresentação usa os textos de fábrica até a primeira publicação." />
    return (
        <ul className="divide-y divide-default rounded-100 border border-default" aria-label="Versões publicadas">
            <AnimatePresence initial={false}>
                {historico.map((item) => (
                    <motion.li key={item.versao} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-wrap items-center justify-between gap-150 px-150 py-100">
                        <span className="flex min-w-0 flex-col">
                            <span className="flex items-center gap-100 text-body font-medium text-default">
                                Versão {item.versao}
                                {item.versao === vigente && <Lozenge appearance="success">Vigente</Lozenge>}
                            </span>
                            <span className="truncate text-body-small text-subtle">
                                {formatLegalDateTime(item.publicadoEm)}
                                {item.publicadoPorNome ? ` · ${item.publicadoPorNome}` : ""}
                                {item.notas ? ` · ${item.notas}` : ""}
                            </span>
                        </span>
                        <span className="flex shrink-0 gap-100">
                            <Button type="button" size="sm" appearance="subtle" iconBefore="eye" aria-label={`Ver versão ${item.versao}`} onClick={() => onView(item.versao)}>
                                Ver
                            </Button>
                            {onRestore && (
                                <Button type="button" size="sm" appearance="subtle" iconBefore="archive-restore" aria-label={`Restaurar a versão ${item.versao} no rascunho`} isLoading={restoring === item.versao} onClick={() => onRestore(item.versao)}>
                                    Restaurar
                                </Button>
                            )}
                        </span>
                    </motion.li>
                ))}
            </AnimatePresence>
        </ul>
    )
}
