"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Textarea } from "@/components/ui/textarea"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { kanbanColumns, labelOf, SALE_STAGE, type FunnelBoardDto } from "../../board"
import { MOVE_JUSTIFICATION_MAX } from "../../constants"

const number = (value: number) => value.toLocaleString("pt-BR")
const leads = (count: number) => (count === 1 ? "1 lead" : `${number(count)} leads`)

export interface BulkMoveChoice {
    etapa: string
    justificativa: string | null
}

interface BulkMoveDialogProps {
    open: boolean
    /** Quadro da empresa (colunas do kanban e regras de cotação). */
    board: FunnelBoardDto
    count: number
    /** Leads da seleção com cotação aberta (`null` enquanto carrega). */
    comCotacaoAberta: number | null
    /** `funnel.move_unjustified`: não pede justificativa. */
    canSkipJustification: boolean
    pending: boolean
    onCancel: () => void
    onConfirm: (choice: BulkMoveChoice) => void
}

/** Volta para Prospecção/Lead cancela as cotações abertas; ir para Convertido segue os requisitos de cada lead. */
/**
 * "Mover de etapa" em lote: escolhe a etapa e confirma "Mover N leads para X?". Uma só
 * justificativa vale para todos (dispensada para quem tem "Mover etapas sem justificativa"); o
 * servidor só a exige nos leads cujo movimento foge da categorização automática.
 */
/** Colunas cujo destino cancela as cotações abertas (ZC-29: a regra vem do quadro da empresa). */
export const cancelsQuotes = (destino: string, board: FunnelBoardDto) => board.colunas.some((column) => column.key === destino && column.tipo === "andamento" && column.cancelaCotacoes)

export function BulkMoveDialog({ open, board, count, comCotacaoAberta, canSkipJustification, pending, onCancel, onConfirm }: BulkMoveDialogProps) {
    const { isVisible, panelProps } = useDialogPresence(open)
    if (!isVisible) return null
    return (
        <Dialog open={isVisible} onOpenChange={(next) => !next && !pending && onCancel()}>
            <DialogContent className="max-w-lg rounded-2xl p-0">
                <motion.div {...panelProps}>
                    <BulkMoveForm board={board} count={count} comCotacaoAberta={comCotacaoAberta} canSkipJustification={canSkipJustification} pending={pending} onCancel={onCancel} onConfirm={onConfirm} />
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}

function BulkMoveForm({ board, count, comCotacaoAberta, canSkipJustification, pending, onCancel, onConfirm }: Omit<BulkMoveDialogProps, "open">) {
    const destinations = kanbanColumns(board).filter((column) => column.tipo === "andamento")
    const [etapa, setEtapa] = useState(destinations[0]?.key ?? SALE_STAGE)
    const [text, setText] = useState("")
    const needsJustification = !canSkipJustification && etapa !== SALE_STAGE
    const justificativa = text.trim()
    const blocked = needsJustification && !justificativa
    const warnQuotes = cancelsQuotes(etapa, board) && (comCotacaoAberta ?? 0) > 0

    return (
        <div className="space-y-4 p-6">
            <DialogHeader>
                <DialogTitle>
                    Mover {leads(count)} para {labelOf(board, etapa)}?
                </DialogTitle>
                <DialogDescription>Cada lead segue as mesmas regras do movimento um a um. Os que não puderem ser movidos aparecem no resumo, com o motivo.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
                <Label id="etapa-lote">Etapa</Label>
                <OptionTabs aria-labelledby="etapa-lote" value={etapa} onChange={setEtapa} options={destinations.map((stage) => ({ value: stage.key, label: stage.nome }))} />
            </div>
            <AnimatePresence initial={false}>
                {etapa === SALE_STAGE && (
                    <motion.p key="convertido" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden text-xs text-muted-foreground">
                        Só entram os leads com exatamente uma cotação aberta (ela vira a aceita). Sem cotação ou com mais de uma, o lead fica de fora.
                    </motion.p>
                )}
                {warnQuotes && (
                    <motion.div key="quotes" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                        <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200" role="alert">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                            {comCotacaoAberta === 1 ? "1 lead tem cotações abertas, que serão canceladas" : `${number(comCotacaoAberta ?? 0)} leads têm cotações abertas, que serão canceladas`} junto com as propostas ligadas.
                        </p>
                    </motion.div>
                )}
                {needsJustification && (
                    <motion.div key="justificativa" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="space-y-1.5 overflow-hidden">
                        <Label htmlFor="justificativa-lote">Justificativa</Label>
                        <Textarea id="justificativa-lote" value={text} onChange={(event) => setText(event.target.value)} maxLength={MOVE_JUSTIFICATION_MAX} placeholder="Vale para todos os leads selecionados" />
                        <p className="text-right text-xs text-muted-foreground">
                            {text.length}/{MOVE_JUSTIFICATION_MAX}
                        </p>
                    </motion.div>
                )}
            </AnimatePresence>
            <DialogFooter className="gap-2">
                <Button variant="outline" onClick={onCancel} disabled={pending}>
                    Voltar
                </Button>
                <Button disabled={blocked || pending || comCotacaoAberta === null} onClick={() => onConfirm({ etapa, justificativa: justificativa || null })}>
                    {pending && <Loader2 className="animate-spin" aria-hidden />} Mover {leads(count)}
                </Button>
            </DialogFooter>
        </div>
    )
}
