"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { LOST_REASONS } from "../constants"

interface LostReasonDialogProps {
    leadName: string | null
    onOpenChange: (open: boolean) => void
    onConfirm: (motivo: string) => void
    /** Textos de outro uso da mesma lista de motivos (ex.: proposta recusada pelo cliente). */
    title?: string
    description?: string
    confirmLabel?: string
}

/** Marcar como perdido EXIGE motivo (FR-020); confirmação explícita. */
export function LostReasonDialog({ leadName, onOpenChange, onConfirm, title, description, confirmLabel }: LostReasonDialogProps) {
    const open = leadName !== null
    const { isVisible, panelProps } = useDialogPresence(open)
    if (!isVisible) return null
    return (
        <Dialog open={isVisible} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md rounded-2xl p-0">
                {/* Estado local vive no formulário: remonta a cada abertura (sem reset em efeito). */}
                <LostReasonForm
                    key={leadName ?? "fechado"}
                    leadName={leadName}
                    panelProps={panelProps}
                    onOpenChange={onOpenChange}
                    onConfirm={onConfirm}
                    title={title}
                    description={description}
                    confirmLabel={confirmLabel}
                />
            </DialogContent>
        </Dialog>
    )
}

function LostReasonForm({
    leadName,
    panelProps,
    onOpenChange,
    onConfirm,
    title = "Marcar como perdido",
    description,
    confirmLabel = "Marcar como perdido",
}: LostReasonDialogProps & { panelProps: ReturnType<typeof useDialogPresence>["panelProps"] }) {
    const [reason, setReason] = useState<string>("")
    const [detail, setDetail] = useState("")
    const motivo = reason === "Outro" ? detail.trim() : reason

    return (
                <motion.div {...panelProps} className="space-y-4 p-6">
                    <DialogHeader>
                        <DialogTitle>{title}</DialogTitle>
                        <DialogDescription>{description ?? `${leadName} sai das colunas ativas e vai para o painel de desfechos.`}</DialogDescription>
                    </DialogHeader>
                    <RadioGroup value={reason} onValueChange={setReason} aria-label="Motivo da perda">
                        {LOST_REASONS.map((item) => (
                            <div key={item} className="flex items-center gap-2">
                                <RadioGroupItem value={item} id={`motivo-${item}`} />
                                <Label htmlFor={`motivo-${item}`} className="text-sm font-normal">
                                    {item}
                                </Label>
                            </div>
                        ))}
                    </RadioGroup>
                    {reason === "Outro" && <Textarea aria-label="Descreva o motivo" value={detail} onChange={(event) => setDetail(event.target.value)} maxLength={300} placeholder="Descreva o motivo" />}
                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button variant="destructive" disabled={!motivo} onClick={() => onConfirm(motivo)}>
                            {confirmLabel}
                        </Button>
                    </DialogFooter>
                </motion.div>
    )
}
