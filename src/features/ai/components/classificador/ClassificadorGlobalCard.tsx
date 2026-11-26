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

export const CLASSIFICADOR_GLOBAL_DESCRIPTION = "Agente Classificador de todas as empresas. Desligado, nenhuma empresa classifica, vê classes ou indicados; as configurações ficam guardadas."
export const CLASSIFICADOR_GLOBAL_ON_TOAST = "Agente Classificador ligado em todas as empresas"
export const CLASSIFICADOR_GLOBAL_OFF_TOAST = "Agente Classificador desligado em todas as empresas"
export const CLASSIFICADOR_GLOBAL_OFF_NOTICE = "O Agente Classificador está desligado em todas as empresas. Os subagentes podem ser configurados, mas só funcionam com ele ligado."

/**
 * Interruptor GLOBAL do Agente Classificador (uso `classificador`): grava na hora, com resposta otimista
 * (volta e avisa se falhar). Desligar pede confirmação, porque para o agente em todas as empresas.
 */
export function ClassificadorGlobalCard({ readOnly }: { readOnly: boolean }) {
    const query = useAiFeature("classificador")
    const save = useSaveAiFeature("classificador", { successMessage: (saved) => (saved.settings.enabled ? CLASSIFICADOR_GLOBAL_ON_TOAST : CLASSIFICADOR_GLOBAL_OFF_TOAST) })
    const [optimistic, setOptimistic] = useState<boolean | null>(null)
    const [confirmOff, setConfirmOff] = useState(false)

    if (query.isLoading) return <Skeleton shape="rect" height="6rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar o Agente Classificador" onRetry={() => void query.refetch()} />
    const enabled = optimistic ?? query.data.settings.enabled

    const apply = (next: boolean) => {
        setOptimistic(next)
        save.mutate({ enabled: next }, { onSettled: () => setOptimistic(null) })
    }

    return (
        <Card>
            <div className="space-y-3">
                <ToggleCard
                    id="ai-classificador-enabled"
                    label="Agente Classificador"
                    description={CLASSIFICADOR_GLOBAL_DESCRIPTION}
                    checked={enabled}
                    onCheckedChange={(next) => (next ? apply(true) : setConfirmOff(true))}
                    disabled={readOnly || save.isPending}
                    onLabel="Ligado"
                    offLabel="Desligado"
                />
                <AnimatePresence initial={false}>
                    {!enabled && (
                        <motion.p key="off" {...reveal} role="note" className="flex items-start gap-2 overflow-hidden text-xs text-muted-foreground">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {CLASSIFICADOR_GLOBAL_OFF_NOTICE}
                        </motion.p>
                    )}
                </AnimatePresence>
            </div>
            <ConfirmDialog
                open={confirmOff}
                onOpenChange={setConfirmOff}
                title="Desligar o Agente Classificador?"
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
