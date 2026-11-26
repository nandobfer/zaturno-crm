"use client"

import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { RequirementsNotice } from "@/components/feedback/RequirementsNotice"
import { Card } from "@/components/zaturno/card"
import { ToggleCard } from "@/components/crm/toggle-card"
import { integrationPath } from "@/lib/integrations/catalog"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { GARIMPEIRO_SETTINGS_TAB_LABELS, type GarimpeiroSettingsTab } from "../../constants"
import { useToggleGarimpeiro } from "../../hooks/useGarimpeiro"
import type { GarimpeiroSettingsDto } from "../../types"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

export const GARIMPEIRO_COMPANY_GLOBAL_OFF = "O Agente Garimpeiro está desligado em Integrações › Inteligência artificial. Enquanto isso, ele não garimpa nesta empresa; a configuração fica guardada."

/**
 * Interruptor do Agente Garimpeiro na empresa (ZC-50), com resposta otimista. Ligar exige os pré-requisitos: cada
 * pendência leva à sub-aba certa (ou à tela global da IA). Plano sem o recurso e global desligado aparecem aqui.
 */
export function GarimpeiroToggleCard({ data, canConfigure, onGoTo }: { data: GarimpeiroSettingsDto; canConfigure: boolean; onGoTo: (tab: GarimpeiroSettingsTab) => void }) {
    const toggle = useToggleGarimpeiro()
    const router = useRouter()
    const { can } = usePermissions()
    const globalOff = !data.global
    const missing = data.pendencias.filter((item) => item.codigo !== "global")
    const blocked = !data.ativo && (globalOff || missing.length > 0)
    const aiLink = can("integrations.ai.view") ? [{ key: "ia", label: "Ir para Inteligência artificial", onClick: () => router.push(`${integrationPath("ai")}/agente-garimpeiro/configuracao`) }] : []
    const links = [...new Map(missing.map((item) => [item.destino.aba, item])).values()].flatMap((item) =>
        item.destino.aba === "global" ? (item.codigo === "plano" ? [] : aiLink) : [{ key: item.destino.aba, label: `Ir para ${GARIMPEIRO_SETTINGS_TAB_LABELS[item.destino.aba]}`, onClick: () => onGoTo(item.destino.aba as GarimpeiroSettingsTab) }],
    )

    return (
        <Card {...guideTarget("garimpeiro.ativo")}>
            <div className="space-y-3">
                <ToggleCard
                    id="garimpeiro-enabled"
                    label="Agente Garimpeiro"
                    description="Busca na web empresas com o perfil da sua empresa alvo ideal e entrega, a cada execução, no máximo uma empresa nova como cliente e lead no funil. Não conversa com ninguém."
                    checked={data.ativo}
                    onCheckedChange={(ativo) => toggle.mutate({ ativo })}
                    disabled={!canConfigure || toggle.isPending || blocked}
                    onLabel="Ligado"
                    offLabel="Desligado"
                />
                <AnimatePresence initial={false}>
                    {globalOff && (
                        <motion.div key="global" {...reveal} className="overflow-hidden">
                            <RequirementsNotice message={GARIMPEIRO_COMPANY_GLOBAL_OFF} links={aiLink} />
                        </motion.div>
                    )}
                    {!globalOff && missing.length > 0 && (
                        <motion.div key="missing" {...reveal} className="overflow-hidden" data-testid="garimpeiro-pendencias">
                            <RequirementsNotice message={`Para ligar: ${missing.map((item) => item.mensagem.charAt(0).toLowerCase() + item.mensagem.slice(1)).join("; ")}.`} links={links} />
                        </motion.div>
                    )}
                    {data.ativo && data.ultimaExecucaoEm && (
                        <motion.p key="last" {...reveal} className="overflow-hidden text-xs text-muted-foreground">
                            Última execução: {new Date(data.ultimaExecucaoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                        </motion.p>
                    )}
                </AnimatePresence>
            </div>
        </Card>
    )
}
