"use client"

import { AnimatePresence, motion } from "framer-motion"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { integrationPath } from "@/lib/integrations/catalog"
import { RequirementsNotice } from "@/components/feedback/RequirementsNotice"
import { Card } from "@/components/zaturno/card"
import { Spinner } from "@/components/zaturno/spinner"
import { ToggleCard } from "@/components/crm/toggle-card"
import { apiErrorMessage } from "@/lib/api"
import { CLASSIFICADOR_TAB_LABELS, RECLASSIFYING_MESSAGE, type ClassificadorTab } from "../../constants"
import { missingMessage } from "../../engine/enable-rules"
import { useToggleClassificador } from "../../hooks/useClassificador"
import type { ClassificadorSettingsDto } from "../../types"

export const CLASSIFICADOR_COMPANY_GLOBAL_OFF = "O Agente Classificador está desligado em Integrações › Inteligência artificial. Enquanto isso, ele não funciona nesta empresa; a configuração fica guardada."

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/**
 * Interruptor do Classificador: começa desligado; ligar exige os pré-requisitos (cada item leva à aba
 * certa). Enquanto a base é reclassificada, mostra o aviso.
 */
export function ClassificadorToggleCard({ data, onGoTo }: { data: ClassificadorSettingsDto; onGoTo: (tab: ClassificadorTab) => void }) {
    const toggle = useToggleClassificador()
    const router = useRouter()
    const { can } = usePermissions()
    // Interruptor global desligado: o da empresa não liga (desligar continua permitido).
    const globalOff = !data.global
    const blocked = !data.ativo && (globalOff || data.faltando.length > 0)
    return (
        <Card>
            <div className="space-y-3">
                <ToggleCard
                    id="classificador-enabled"
                    label="Agente Classificador"
                    description="Analisa nos bastidores toda a base de clientes: classifica em classes da empresa, mostra quem está no momento de comprar de novo e indica, na campanha, quem tem mais chance de comprar. Não conversa com clientes."
                    checked={data.ativo}
                    onCheckedChange={(ativo) => toggle.mutate({ ativo }, { onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível alterar o Classificador.")) })}
                    disabled={toggle.isPending || blocked}
                    onLabel="Ligado"
                    offLabel="Desligado"
                />
                <AnimatePresence initial={false}>
                    {globalOff && (
                        <motion.div key="global" {...reveal} className="overflow-hidden">
                            <RequirementsNotice
                                message={CLASSIFICADOR_COMPANY_GLOBAL_OFF}
                                // A aba do Agente Classificador abre no primeiro subagente (ZC-27).
                                links={can("integrations.ai.view") ? [{ key: "ia", label: "Ir para Inteligência artificial", onClick: () => router.push(`${integrationPath("ai")}/agente-classificador/classificador-explanation`) }] : []}
                            />
                        </motion.div>
                    )}
                    {!globalOff && blocked && (
                        <motion.div key="missing" {...reveal} className="overflow-hidden">
                            <RequirementsNotice
                                message={missingMessage(data.faltando)}
                                links={[...new Map(data.faltando.map((item) => [item.tab, item])).values()].map((item) => ({ key: item.tab, label: `Ir para ${CLASSIFICADOR_TAB_LABELS[item.tab]}`, onClick: () => onGoTo(item.tab) }))}
                            />
                        </motion.div>
                    )}
                    {data.ativo && !globalOff && data.execucao.rodando && (
                        <motion.p key="running" {...reveal} role="status" className="flex items-center gap-2 overflow-hidden text-sm text-muted-foreground">
                            <Spinner size="sm" label="" /> {RECLASSIFYING_MESSAGE}
                        </motion.p>
                    )}
                    {data.ativo && !globalOff && !data.execucao.rodando && data.execucao.falha && (
                        <motion.p key="failed" {...reveal} role="alert" className="overflow-hidden text-sm text-danger">
                            A última classificação falhou. Ela será feita de novo na próxima rotina diária ou ao salvar a configuração.
                        </motion.p>
                    )}
                </AnimatePresence>
            </div>
        </Card>
    )
}
