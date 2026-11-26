"use client"

import { useCallback, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Brain, History, Settings2 } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Tabs, TabsPanel } from "@/components/zaturno/tabs"
import { ErrorState } from "@/components/feedback/ErrorState"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { tabMotionProps } from "@/features/cadastros/motion/tab-motion"
import { useGuardedTab, useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { AgentMemoryUniverseCard } from "@/features/engramind/components/AgentMemoryUniverseCard"
import { useCompanies } from "@/features/companies/hooks/useCompanies"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { GARIMPEIRO_GLOBAL_TAB_LABELS, GARIMPEIRO_GLOBAL_TABS, type GarimpeiroGlobalTab } from "@/features/garimpeiro/constants"
import { GarimpeiroRunsList } from "@/features/garimpeiro/components/runs/GarimpeiroRunsList"
import { AI_PATH } from "../../constants"
import { useAiFeature } from "../../hooks/useAi"
import { GarimpeiroFeatureForm } from "./GarimpeiroFeatureForm"
import { GarimpeiroGlobalCard } from "./GarimpeiroGlobalCard"
import { GarimpeiroScheduleCard } from "./GarimpeiroScheduleCard"

const ICONS = { configuracao: Settings2, memorias: Brain, execucoes: History } as const
const GLOBAL_SCOPE = { area: "admin", scope: { kind: "garimpeiro-global" } } as const
const GLOBAL_MESSAGES = { "network.agentEmpty": "Nenhuma memória global. O agente grava aqui o que aprende e vale para todas as empresas." }

/**
 * Aba "Agente Garimpeiro" (ZC-50) em Integrações › Inteligência artificial: o interruptor global no topo e as sub-abas
 * Configuração (modelo, dados, motor, JEV e a rotina espelhada nos Crons), Memórias (globais) e Execuções (todas as
 * empresas). Ler: `integrations.ai.view`; gravar: `integrations.ai.edit`.
 */
export function GarimpeiroFeatureTab({ onDirtyChange, readOnly }: { onDirtyChange: (dirty: boolean) => void; readOnly: boolean }) {
    const query = useAiFeature("garimpeiro")
    const { can } = usePermissions()
    const companies = useCompanies({ enabled: can("companies.view") })
    const route = useTabRoute<GarimpeiroGlobalTab>(`${AI_PATH}/agente-garimpeiro`, GARIMPEIRO_GLOBAL_TABS)
    const sub: GarimpeiroGlobalTab = route.active ?? "configuracao"
    const [dirty, setDirty] = useState(false)
    const change = useCallback(
        (value: boolean) => {
            setDirty(value)
            onDirtyChange(value)
        },
        [onDirtyChange],
    )
    const { select, pendingTab, confirmDiscard, cancelDiscard } = useGuardedTab(route, dirty, () => change(false))

    if (query.isLoading) return <Skeleton shape="rect" height="24rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar a configuração" onRetry={() => void query.refetch()} />

    return (
        <div className="space-y-4">
            <GarimpeiroGlobalCard settings={query.data.settings} availability={query.data.availability} readOnly={readOnly} />
            <Tabs
                label="Seções do Agente Garimpeiro"
                items={GARIMPEIRO_GLOBAL_TABS.map((id) => ({ value: id, label: GARIMPEIRO_GLOBAL_TAB_LABELS[id], icon: ICONS[id] }))}
                value={sub}
                onValueChange={(value) => select(value as GarimpeiroGlobalTab)}
                activationMode="manual"
                className="gap-4"
            >
                <AnimatePresence mode="wait" initial={false}>
                    <TabsPanel key={sub} value={sub} forceMount asChild>
                        <motion.div {...tabMotionProps} className="space-y-4">
                            {sub === "configuracao" && (
                                <>
                                    <GarimpeiroFeatureForm data={query.data} onDirtyChange={change} readOnly={readOnly} />
                                    <GarimpeiroScheduleCard readOnly={readOnly} />
                                </>
                            )}
                            {sub === "memorias" && (
                                <AgentMemoryUniverseCard
                                    scopeRef={GLOBAL_SCOPE}
                                    agent="garimpeiro"
                                    title="Memórias globais"
                                    description="O que o Agente Garimpeiro aprendeu e vale em todas as empresas (fontes, segmentos, cuidados). Clique numa memória para ver o texto completo."
                                    allowCreate={!readOnly}
                                    readOnly={readOnly}
                                    messages={GLOBAL_MESSAGES}
                                />
                            )}
                            {sub === "execucoes" && <GarimpeiroRunsList scope={{ kind: "global" }} companies={companies.data?.map((company) => ({ id: company.id, nome: company.nome }))} />}
                        </motion.div>
                    </TabsPanel>
                </AnimatePresence>
            </Tabs>
            <UnsavedChangesDialog open={pendingTab !== null} onContinue={cancelDiscard} onDiscard={confirmDiscard} />
        </div>
    )
}
