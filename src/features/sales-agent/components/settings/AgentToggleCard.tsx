"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Bot } from "lucide-react"
import { RequirementsNotice } from "@/components/feedback/RequirementsNotice"
import { toast } from "sonner"
import { Card, CardContent } from "@/components/ui/card"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { ToggleCard } from "@/components/crm/toggle-card"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import type { SalesAgentSettingsDto } from "../../types"
import type { EnableTab } from "../../utils/rules"
import { missingMessage } from "../../utils/rules"
import { useToggleSalesAgent } from "../../hooks/useSalesAgent"
import { SALES_AGENT_NAME } from "../../constants"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/**
 * Interruptor do agente: ligar exige os pré-requisitos (o que falta aparece com o link para a aba);
 * desligar com conversas em andamento pede confirmação (elas seguem para o vendedor ou o Bolsão).
 */
export function AgentToggleCard({ data, onGoTo }: { data: SalesAgentSettingsDto; onGoTo: (tab: EnableTab) => void }) {
    const toggle = useToggleSalesAgent()
    const [confirmOff, setConfirmOff] = useState<number | null>(null)

    const change = (ativo: boolean, confirmar = false) =>
        toggle.mutate(
            { ativo, confirmar },
            {
                onError: (error) => {
                    if (apiErrorCode(error) === "AGENT_HAS_CONVERSATIONS") setConfirmOff(data.conversasAtivas || 1)
                    else toast.error(apiErrorMessage(error, "Não foi possível alterar o agente."))
                },
            },
        )

    return (
        <Card>
            <CardContent className="space-y-3 pt-6">
                <ToggleCard
                    id="sales-agent-enabled"
                    label={SALES_AGENT_NAME}
                    description="Atende sozinho no WhatsApp os leads em Prospecção e Lead, qualifica, recomenda e passa ao vendedor com o resumo e a cotação montada."
                    checked={data.ativo}
                    onCheckedChange={(next) => {
                        if (!next && data.conversasAtivas > 0) setConfirmOff(data.conversasAtivas)
                        else change(next)
                    }}
                    disabled={toggle.isPending || (!data.ativo && data.faltando.length > 0)}
                    onLabel="Ligado"
                    offLabel="Desligado"
                />
                <AnimatePresence initial={false}>
                    {!data.ativo && data.faltando.length > 0 && (
                        <motion.div key="missing" {...reveal} className="overflow-hidden">
                            <RequirementsNotice
                                message={missingMessage(data.faltando)}
                                links={data.faltando.map((item) => ({
                                    key: item.tab + item.label,
                                    label: item.tab === "ia" ? "Ver a integração de IA" : item.tab === "produtos" ? "Cadastrar produtos" : `Ir para ${item.tab === "geral" ? "Geral" : "Qualificação"}`,
                                    onClick: () => onGoTo(item.tab),
                                }))}
                            />
                        </motion.div>
                    )}
                    {data.ativo && !data.ia.available && (
                        <motion.p key="ia" {...reveal} className="flex items-start gap-2 overflow-hidden text-sm text-amber-800 dark:text-amber-200">
                            <Bot className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {data.ia.reason}
                        </motion.p>
                    )}
                </AnimatePresence>
            </CardContent>
            <ConfirmDialog
                open={confirmOff !== null}
                onOpenChange={(open) => !open && setConfirmOff(null)}
                title="Desligar o agente?"
                description={`${confirmOff ?? 0} conversas estão com o agente agora. Ao desligar, elas vão para o vendedor de cada cliente ou para o Bolsão.`}
                confirmLabel="Desligar"
                variant="destructive"
                onConfirm={() => {
                    setConfirmOff(null)
                    change(false, true)
                }}
            />
        </Card>
    )
}
