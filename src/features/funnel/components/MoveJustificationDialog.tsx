"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { MOVE_JUSTIFICATION_MAX } from "../constants"
import { useFunnelBoard } from "../hooks/useFunnelBoard"
import type { PendingJustification } from "../hooks/useJustifiedMove"

interface MoveJustificationDialogProps {
    pending: PendingJustification | null
    onCancel: () => void
    onConfirm: (justificativa: string) => void
}

/**
 * Movimento manual fora da categorização automática: etapa de origem → destino e justificativa
 * obrigatória. Confirmar move o card; cancelar deixa o card onde estava.
 */
export function MoveJustificationDialog({ pending, onCancel, onConfirm }: MoveJustificationDialogProps) {
    // Mantém o último movimento para a animação de saída.
    const [last, setLast] = useState<PendingJustification | null>(pending)
    if (pending && pending !== last) setLast(pending)
    const { isVisible, panelProps } = useDialogPresence(pending !== null)
    if (!isVisible || !last) return null
    return (
        <Dialog open={isVisible} onOpenChange={(open) => !open && onCancel()}>
            <DialogContent className="max-w-md rounded-2xl p-0">
                {/* Estado local vive no formulário: remonta a cada movimento (sem reset em efeito). */}
                <JustificationForm key={`${last.card.id}-${last.target.etapa}`} pending={last} panelProps={panelProps} onCancel={onCancel} onConfirm={onConfirm} />
            </DialogContent>
        </Dialog>
    )
}

function JustificationForm({
    pending,
    panelProps,
    onCancel,
    onConfirm,
}: {
    pending: PendingJustification
    panelProps: ReturnType<typeof useDialogPresence>["panelProps"]
    onCancel: () => void
    onConfirm: (justificativa: string) => void
}) {
    const [text, setText] = useState("")
    const justificativa = text.trim()
    const { card, target } = pending
    const { labelOf } = useFunnelBoard()

    return (
        <motion.div {...panelProps} className="space-y-4 p-6">
            <DialogHeader>
                <DialogTitle>Justificar movimentação</DialogTitle>
                <DialogDescription>
                    {card.razaoSocial}: este movimento foge da categorização automática do funil. Informe o motivo para concluir.
                </DialogDescription>
            </DialogHeader>
            <div className="flex items-center gap-2 text-sm font-medium" aria-label="Etapas">
                <span className="rounded-full border px-2.5 py-0.5">{labelOf(card.etapa)}</span>
                <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                <span className="rounded-full border border-primary px-2.5 py-0.5 text-primary">{labelOf(target.etapa)}</span>
            </div>
            <div className="space-y-1.5">
                <Label htmlFor="justificativa-movimento">Justificativa</Label>
                <Textarea
                    id="justificativa-movimento"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    maxLength={MOVE_JUSTIFICATION_MAX}
                    placeholder="Ex.: cliente respondeu por telefone"
                    autoFocus
                />
                <p className="text-right text-xs text-muted-foreground">
                    {text.length}/{MOVE_JUSTIFICATION_MAX}
                </p>
            </div>
            <DialogFooter className="gap-2">
                <Button variant="outline" onClick={onCancel}>
                    Cancelar
                </Button>
                <Button disabled={!justificativa} onClick={() => onConfirm(justificativa)}>
                    Confirmar movimentação
                </Button>
            </DialogFooter>
        </motion.div>
    )
}
