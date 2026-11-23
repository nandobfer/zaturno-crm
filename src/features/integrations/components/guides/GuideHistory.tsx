"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Eye, RotateCcw } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Lozenge } from "@/components/zaturno/lozenge"
import { formatLegalDateTime } from "@/features/legal/utils/format"
import { useActivateGuideVersion } from "@/features/guides/hooks/useGuidesAdmin"
import type { GuideDetailDto } from "@/features/guides/types"

/** Versões publicadas do guia (ZC-24): selo "Vigente", "Ver" e, para quem edita, "Tornar ativa" (auditado). */
export function GuideHistory({ detail, canEdit, onView }: { detail: GuideDetailDto; canEdit: boolean; onView: (versao: number) => void }) {
    const activate = useActivateGuideVersion(detail.id)
    const [target, setTarget] = useState<number | null>(null)
    if (!detail.historico.length) return <EmptyState size="sm" icon="file-text" title="Nenhuma versão publicada" description="O guia só aparece na tela depois da primeira publicação." />
    return (
        <>
            <ul className="divide-y divide-default rounded-100 border border-default" aria-label="Versões publicadas">
                <AnimatePresence initial={false}>
                    {detail.historico.map((item) => (
                        <motion.li key={item.versao} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-wrap items-center justify-between gap-150 px-150 py-100">
                            <span className="flex min-w-0 flex-col">
                                <span className="flex items-center gap-100 text-body font-medium text-default">
                                    Versão {item.versao}
                                    {item.versao === detail.versaoAtiva && <Lozenge appearance="success">Vigente</Lozenge>}
                                    {item.reexibir && <Lozenge appearance="information">Mostrada de novo</Lozenge>}
                                </span>
                                <span className="truncate text-body-small text-subtle">
                                    {formatLegalDateTime(item.publicadoEm)}
                                    {item.publicadoPorNome ? ` · ${item.publicadoPorNome}` : ""}
                                    {item.notas ? ` · ${item.notas}` : ""}
                                </span>
                            </span>
                            <span className="flex shrink-0 gap-100">
                                <Button type="button" size="sm" appearance="subtle" iconBefore={Eye} aria-label={`Ver versão ${item.versao}`} onClick={() => onView(item.versao)}>
                                    Ver
                                </Button>
                                {canEdit && item.versao !== detail.versaoAtiva && (
                                    <Button type="button" size="sm" appearance="subtle" iconBefore={RotateCcw} aria-label={`Tornar a versão ${item.versao} ativa`} onClick={() => setTarget(item.versao)}>
                                        Tornar ativa
                                    </Button>
                                )}
                            </span>
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
            <ConfirmDialog
                open={target !== null}
                onOpenChange={(open) => !open && setTarget(null)}
                title={`Tornar a versão ${target ?? ""} ativa?`}
                description="A tela passa a mostrar esta versão na próxima abertura do guia. Nenhuma versão nova é criada e quem já viu o guia não o vê de novo."
                confirmLabel="Tornar ativa"
                onConfirm={() => (target ? activate.mutateAsync({ versao: target, rev: detail.rev }).then(() => setTarget(null)) : undefined)}
            />
        </>
    )
}
