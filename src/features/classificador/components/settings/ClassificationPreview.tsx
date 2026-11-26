"use client"

import { AnimatePresence, motion } from "framer-motion"
import { ArrowDown, ArrowUp, Eye } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { tableRow } from "@/components/motion/presets"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Spinner } from "@/components/zaturno/spinner"
import { REPURCHASE_LABELS } from "../../constants"
import { useClassificadorPreview } from "../../hooks/useClassificador"
import type { PreviewInput } from "../../schemas"
import { ClassificadorClassBadge } from "../ClassificadorBadges"

/**
 * Prévia antes de salvar (abas Sinais e pesos, Classes, Recompra): quantos clientes cairiam em cada
 * classe e situação de recompra com a configuração em edição, ao lado da situação atual, e quantos
 * sobem e descem. Nada muda na base até alguém salvar.
 */
export function ClassificationPreview({ draft }: { draft: PreviewInput | null }) {
    const query = useClassificadorPreview(draft)
    const data = query.data
    return (
        <section aria-label="Prévia da classificação" className="space-y-3 rounded-md border bg-muted/20 p-4">
            <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <Eye className="h-4 w-4 text-brand" aria-hidden /> Prévia com a configuração em edição
                </h3>
                {query.isFetching && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground" role="status">
                        <Spinner size="sm" label="" /> Calculando…
                    </span>
                )}
            </div>
            {!draft ? (
                <p className="text-xs text-muted-foreground">Corrija os campos para ver a prévia.</p>
            ) : query.isLoading ? (
                <Skeleton shape="rect" className="h-28" />
            ) : query.isError || !data ? (
                <p className="text-xs text-danger">Não foi possível calcular a prévia agora.</p>
            ) : (
                <>
                    <div className="flex flex-wrap gap-4 text-sm">
                        <span className="flex items-center gap-1 text-success">
                            <ArrowUp className="h-4 w-4" aria-hidden /> <AnimatedNumber value={data.sobem} className="font-semibold tabular-nums" /> sobem de classe
                        </span>
                        <span className="flex items-center gap-1 text-warning">
                            <ArrowDown className="h-4 w-4" aria-hidden /> <AnimatedNumber value={data.descem} className="font-semibold tabular-nums" /> descem de classe
                        </span>
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                        <PreviewTable
                            title="Classes"
                            rows={data.classes.map((row) => ({ key: row.id, label: <ClassificadorClassBadge classe={{ nome: row.nome, cor: row.cor }} size="sm" />, atual: row.atual, nova: row.nova }))}
                        />
                        <PreviewTable title="Recompra" rows={data.recompra.map((row) => ({ key: row.status, label: REPURCHASE_LABELS[row.status], atual: row.atual, nova: row.nova }))} />
                    </div>
                    <p className="text-[11px] text-muted-foreground">A prévia não muda nenhum cliente. A base só é reclassificada quando você salva.</p>
                </>
            )}
        </section>
    )
}

function PreviewTable({ title, rows }: { title: string; rows: Array<{ key: string; label: React.ReactNode; atual: number; nova: number }> }) {
    return (
        <table className="w-full text-sm">
            <thead>
                <tr className="text-left text-xs text-muted-foreground">
                    <th className="pb-1 font-medium">{title}</th>
                    <th className="pb-1 text-right font-medium">Atual</th>
                    <th className="pb-1 text-right font-medium">Com a edição</th>
                </tr>
            </thead>
            <tbody>
                <AnimatePresence initial={false}>
                    {rows.map((row) => (
                        <motion.tr key={row.key} variants={tableRow} initial="hidden" animate="visible" exit="exit" className="border-t">
                            <td className="py-1.5">{row.label}</td>
                            <td className="py-1.5 text-right tabular-nums text-muted-foreground">
                                <AnimatedNumber value={row.atual} />
                            </td>
                            <td className="py-1.5 text-right font-medium tabular-nums">
                                <AnimatedNumber value={row.nova} />
                            </td>
                        </motion.tr>
                    ))}
                </AnimatePresence>
            </tbody>
        </table>
    )
}
