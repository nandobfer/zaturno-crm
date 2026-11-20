"use client"

import { useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { useVirtualizer } from "@tanstack/react-virtual"
import { CheckCircle2, ChevronDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { cn } from "@/lib/utils"
import type { BulkResultDto, BulkSkippedDto } from "../../types"

export type BulkActionKind = "atribuir" | "mover" | "perder"

const number = (value: number) => value.toLocaleString("pt-BR")

const DONE: Record<BulkActionKind, [string, string]> = {
    atribuir: ["atribuído", "atribuídos"],
    mover: ["movido", "movidos"],
    perder: ["marcado como perdido", "marcados como perdidos"],
}
const NOT_DONE: Record<BulkActionKind, [string, string]> = {
    atribuir: ["pôde ser atribuído", "puderam ser atribuídos"],
    mover: ["pôde ser movido", "puderam ser movidos"],
    perder: ["pôde ser marcado", "puderam ser marcados"],
}

/** "1.180 leads movidos. 60 não puderam ser movidos." */
export function bulkSummary(kind: BulkActionKind, result: Pick<BulkResultDto, "aplicados" | "ignorados">): string {
    const done = result.aplicados
    const skipped = result.ignorados.length
    const first = `${done === 1 ? "1 lead" : `${number(done)} leads`} ${DONE[kind][done === 1 ? 0 : 1]}.`
    if (!skipped) return first
    return `${first} ${number(skipped)} não ${NOT_DONE[kind][skipped === 1 ? 0 : 1]}.`
}

const ROW = 52

function SkippedRow({ skipped }: { skipped: BulkSkippedDto }) {
    return (
        <>
            <p className="truncate text-sm font-medium">{skipped.nome}</p>
            <p className="truncate text-xs text-muted-foreground" title={skipped.motivo}>
                {skipped.motivo}
            </p>
        </>
    )
}

/** Até 50 motivos, lista simples; acima disso, virtualizada. */
function SkippedList({ items }: { items: BulkSkippedDto[] }) {
    if (items.length <= 50) {
        return (
            <ul className="max-h-72 overflow-y-auto rounded-lg border bg-muted/30" data-testid="bulk-skipped">
                {items.map((skipped) => (
                    <li key={skipped.leadId} className="border-b px-3 py-1.5 last:border-b-0">
                        <SkippedRow skipped={skipped} />
                    </li>
                ))}
            </ul>
        )
    }
    return <VirtualSkippedList items={items} />
}

function VirtualSkippedList({ items }: { items: BulkSkippedDto[] }) {
    const ref = useRef<HTMLDivElement>(null)
    const virtualizer = useVirtualizer({ count: items.length, getScrollElement: () => ref.current, estimateSize: () => ROW, overscan: 6 })
    return (
        <div ref={ref} className="max-h-72 overflow-y-auto rounded-lg border bg-muted/30" data-testid="bulk-skipped">
            <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                {virtualizer.getVirtualItems().map((item) => {
                    const skipped = items[item.index]!
                    return (
                        <div key={skipped.leadId} style={{ position: "absolute", top: 0, left: 0, right: 0, height: ROW, transform: `translateY(${item.start}px)` }} className="border-b px-3 py-1.5">
                            <SkippedRow skipped={skipped} />
                        </div>
                    )
                })}
            </div>
        </div>
    )
}

/** Resumo da ação em lote com "Ver motivos" (cada lead que ficou de fora e por quê). */
export function BulkResultDialog({ result, onClose }: { result: { kind: BulkActionKind; data: BulkResultDto } | null; onClose: () => void }) {
    const [last, setLast] = useState(result)
    if (result && result !== last) setLast(result)
    const { isVisible, panelProps } = useDialogPresence(result !== null)
    const [showReasons, setShowReasons] = useState(false)
    if (!isVisible || !last) return null
    const skipped = last.data.ignorados
    return (
        <Dialog open={isVisible} onOpenChange={(open) => !open && (setShowReasons(false), onClose())}>
            <DialogContent className="max-w-lg rounded-2xl p-0">
                <motion.div {...panelProps} className="space-y-4 p-6">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden /> Ação concluída
                        </DialogTitle>
                        <DialogDescription>{bulkSummary(last.kind, last.data)}</DialogDescription>
                    </DialogHeader>
                    {skipped.length > 0 && (
                        <div className="space-y-2">
                            <Button variant="outline" size="sm" aria-expanded={showReasons} onClick={() => setShowReasons((open) => !open)}>
                                Ver motivos <ChevronDown className={cn("h-4 w-4 transition-transform", showReasons && "rotate-180")} aria-hidden />
                            </Button>
                            <AnimatePresence initial={false}>
                                {showReasons && (
                                    <motion.div key="reasons" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                                        <SkippedList items={skipped} />
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    )}
                    <DialogFooter>
                        <Button
                            onClick={() => {
                                setShowReasons(false)
                                onClose()
                            }}
                        >
                            Fechar
                        </Button>
                    </DialogFooter>
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}
