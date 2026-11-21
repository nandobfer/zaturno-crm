"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Lozenge } from "@/components/zaturno/lozenge"
import type { LegalVersionSummary } from "@/features/legal/types"
import { formatLegalDateTime } from "@/features/legal/utils/format"

/** Versões publicadas (da mais nova para a mais antiga), cada uma com "Ver". */
export function LegalHistoryList({ historico, vigente, onView }: { historico: LegalVersionSummary[]; vigente: number | null; onView: (versao: number) => void }) {
    if (!historico.length) return <EmptyState size="sm" icon="file-text" title="Nenhuma versão publicada" description="Publique a primeira versão para abrir o cadastro de novos usuários." />
    return (
        <ul className="divide-y divide-default rounded-100 border border-default" aria-label="Versões publicadas">
            <AnimatePresence initial={false}>
                {historico.map((item) => (
                    <motion.li key={item.versao} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center justify-between gap-150 px-150 py-100">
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
                        <Button type="button" size="sm" appearance="subtle" iconBefore="eye" aria-label={`Ver versão ${item.versao}`} onClick={() => onView(item.versao)}>
                            Ver
                        </Button>
                    </motion.li>
                ))}
            </AnimatePresence>
        </ul>
    )
}
