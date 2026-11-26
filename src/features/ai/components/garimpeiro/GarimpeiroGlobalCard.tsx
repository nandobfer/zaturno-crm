"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Info } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { ToggleCard } from "@/components/crm/toggle-card"
import type { GarimpeiroFeatureSettings } from "../../schemas"
import type { AiFeatureAvailability } from "../../types"
import { useSaveAiFeature } from "../../hooks/useAi"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

export const GARIMPEIRO_GLOBAL_DESCRIPTION = "Agente Garimpeiro de todas as empresas. Desligado, nenhuma empresa garimpa; a configuração de cada empresa fica guardada e volta ao religar."

/**
 * Interruptor GLOBAL do Agente Garimpeiro (ZC-50): grava na hora com resposta otimista (volta e avisa se falhar).
 * Desligar pede confirmação: os turnos da fila são recusados e o que está rodando termina.
 */
export function GarimpeiroGlobalCard({ settings, availability, readOnly }: { settings: GarimpeiroFeatureSettings; availability: AiFeatureAvailability; readOnly: boolean }) {
    const save = useSaveAiFeature("garimpeiro", { successMessage: (saved) => (saved.settings.enabled ? "Agente Garimpeiro ligado em todas as empresas" : "Agente Garimpeiro desligado em todas as empresas") })
    const [optimistic, setOptimistic] = useState<boolean | null>(null)
    const [confirmOff, setConfirmOff] = useState(false)
    const enabled = optimistic ?? settings.enabled

    const apply = (next: boolean) => {
        setOptimistic(next)
        save.mutate({ ...settings, enabled: next }, { onSettled: () => setOptimistic(null) })
    }

    return (
        <Card>
            <div className="space-y-3">
                <ToggleCard
                    id="ai-garimpeiro-enabled"
                    label="Agente Garimpeiro"
                    description={GARIMPEIRO_GLOBAL_DESCRIPTION}
                    checked={enabled}
                    onCheckedChange={(next) => (next ? apply(true) : setConfirmOff(true))}
                    disabled={readOnly || save.isPending}
                    onLabel="Ligado"
                    offLabel="Desligado"
                />
                <AnimatePresence initial={false}>
                    {availability.reason && (enabled || !availability.available) && (
                        <motion.p key="availability" {...reveal} role="note" className="flex items-start gap-2 overflow-hidden text-xs text-muted-foreground">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {availability.reason}
                        </motion.p>
                    )}
                </AnimatePresence>
            </div>
            <ConfirmDialog
                open={confirmOff}
                onOpenChange={setConfirmOff}
                title="Desligar o Agente Garimpeiro?"
                description="Ele para em todas as empresas: as execuções na fila são recusadas e a que está rodando termina. As configurações das empresas ficam guardadas e voltam ao religar."
                confirmLabel="Desligar"
                onConfirm={() => {
                    setConfirmOff(false)
                    apply(false)
                }}
            />
        </Card>
    )
}
