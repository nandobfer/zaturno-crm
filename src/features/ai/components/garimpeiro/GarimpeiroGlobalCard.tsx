"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Info } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ToggleCard } from "@/components/crm/toggle-card"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useAiFeature, useSaveAiFeature } from "../../hooks/useAi"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

export const GARIMPEIRO_GLOBAL_DESCRIPTION = "Agente Garimpeiro de todas as empresas. Desligado, nenhuma empresa classifica, vê classes ou indicados; as configurações ficam guardadas."
export const GARIMPEIRO_GLOBAL_ON_TOAST = "Agente Garimpeiro ligado em todas as empresas"
export const GARIMPEIRO_GLOBAL_OFF_TOAST = "Agente Garimpeiro desligado em todas as empresas"
export const GARIMPEIRO_GLOBAL_OFF_NOTICE = "O Agente Garimpeiro está desligado em todas as empresas. Os subagentes podem ser configurados, mas só funcionam com ele ligado."

/**
 * Interruptor GLOBAL do Agente Garimpeiro (uso `garimpeiro`): grava na hora, com resposta otimista
 * (volta e avisa se falhar). Desligar pede confirmação, porque para o agente em todas as empresas.
 */
export function GarimpeiroGlobalCard({ readOnly }: { readOnly: boolean }) {
    const query = useAiFeature("garimpeiro")
    const save = useSaveAiFeature("garimpeiro", { successMessage: (saved) => (saved.settings.enabled ? GARIMPEIRO_GLOBAL_ON_TOAST : GARIMPEIRO_GLOBAL_OFF_TOAST) })
    const [optimistic, setOptimistic] = useState<boolean | null>(null)
    const [confirmOff, setConfirmOff] = useState(false)

    if (query.isLoading) return <Skeleton shape="rect" height="6rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar o Agente Garimpeiro" onRetry={() => void query.refetch()} />
    const enabled = optimistic ?? query.data.settings.enabled

    const apply = (next: boolean) => {
        setOptimistic(next)
        save.mutate({ enabled: next }, { onSettled: () => setOptimistic(null) })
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
                    {!enabled && (
                        <motion.p key="off" {...reveal} role="note" className="flex items-start gap-2 overflow-hidden text-xs text-muted-foreground">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {GARIMPEIRO_GLOBAL_OFF_NOTICE}
                        </motion.p>
                    )}
                </AnimatePresence>
            </div>
            <ConfirmDialog
                open={confirmOff}
                onOpenChange={setConfirmOff}
                title="Desligar o Agente Garimpeiro?"
                description="Ele para em todas as empresas: sem classificação diária, classe na ficha, indicados na campanha, Oportunidades e Resultado. As configurações e a última classificação ficam guardadas e voltam ao religar."
                confirmLabel="Desligar"
                onConfirm={() => {
                    setConfirmOff(false)
                    apply(false)
                }}
            />
        </Card>
    )
}
