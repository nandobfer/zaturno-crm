"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Check, CircleSlash, Loader2, ShieldQuestion, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { friendlyError } from "../../friendly"
import type { AssistantStepPart } from "../../types"

const CONFIRMATION_LABELS = { confirmed: "Confirmada", cancelled: "Cancelada", failed: "Não deu certo", expired: "Expirada" } as const

interface AssistantStepCardProps {
    part: AssistantStepPart
    onDecide?: (actionId: string, decision: "confirm" | "cancel") => void
    deciding?: boolean
}

/**
 * Passo do assistente SEM termos técnicos (versão amigável do `OpexToolCard`): só o rótulo humano ("Consultando
 * clientes…") e o estado. Sem nome de ferramenta, Entrada/Resultado, duração nem erro cru; a falha vira frase.
 */
export function AssistantStepCard({ part, onDecide, deciding }: AssistantStepCardProps) {
    const confirmation = part.confirmation
    const failed = part.state === "error"
    return (
        <div className={cn("rounded-lg border bg-muted/20 text-xs", failed && "border-destructive/30")} data-testid="assistant-step">
            <div className="flex items-center gap-2 px-2.5 py-1.5">
                <AnimatePresence mode="wait" initial={false}>
                    <motion.span key={confirmation?.status === "pending" ? "ask" : part.state} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={{ duration: 0.15 }} className="flex shrink-0">
                        {confirmation?.status === "pending" ? (
                            <ShieldQuestion className="h-3.5 w-3.5 text-amber-500" aria-label="Pede sua confirmação" />
                        ) : part.state === "running" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-label="Em andamento" />
                        ) : failed ? (
                            <X className="h-3.5 w-3.5 text-destructive" aria-label="Não deu certo" />
                        ) : (
                            <Check className="h-3.5 w-3.5 text-primary" aria-label="Concluído" />
                        )}
                    </motion.span>
                </AnimatePresence>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {part.label}
                    {part.state === "running" ? "…" : ""}
                </span>
            </div>
            {failed && !confirmation && <p className="border-t px-2.5 py-1.5 text-destructive">{friendlyError(part.errorCode)}</p>}
            {confirmation && (
                <div className="space-y-2 border-t px-2.5 py-2" data-testid="assistant-confirmation">
                    <p className="whitespace-pre-line break-words text-foreground">{confirmation.summary}</p>
                    {confirmation.status === "pending" ? (
                        <div className="flex gap-2">
                            <Button type="button" size="sm" className="h-7 px-3 text-xs" disabled={deciding || !onDecide} onClick={() => onDecide?.(confirmation.actionId, "confirm")}>
                                Confirmar
                            </Button>
                            <Button type="button" size="sm" variant="outline" className="h-7 px-3 text-xs" disabled={deciding || !onDecide} onClick={() => onDecide?.(confirmation.actionId, "cancel")}>
                                Cancelar
                            </Button>
                        </div>
                    ) : (
                        <p className="flex items-center gap-1.5 text-muted-foreground">
                            <CircleSlash className="h-3 w-3" aria-hidden /> {CONFIRMATION_LABELS[confirmation.status]}
                        </p>
                    )}
                </div>
            )}
        </div>
    )
}
