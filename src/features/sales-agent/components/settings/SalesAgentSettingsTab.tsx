"use client"

import { useCallback, useState } from "react"
import { useRouter } from "next/navigation"
import { BookOpen, Brain, FlaskConical, ListChecks, MessageSquareWarning, Settings2, Sparkles } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { integrationPath } from "@/lib/integrations/catalog"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { MemoryList } from "@/features/ai/components/memories/MemoryList"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { salesAgentKeys, useKnowledgeCards, useSalesAgentRealtime, useSalesAgentSettings } from "../../hooks/useSalesAgent"
import type { EnableTab } from "../../utils/rules"
import { SimulatorTab } from "../simulator/SimulatorTab"
import { AgentToggleCard } from "./AgentToggleCard"
import { GeneralSection } from "./GeneralSection"
import { KnowledgeSection } from "./KnowledgeSection"
import { OpportunitiesSection } from "./OpportunitiesSection"
import { QualificationSection } from "./QualificationSection"
import { TopicsSection } from "./TopicsSection"

type AgentTab = "geral" | "qualificacao" | "conhecimento" | "assuntos" | "oportunidades" | "memorias" | "simulador"

const TABS: IntegrationTabDef<AgentTab>[] = [
    { id: "geral", label: "Geral", icon: Settings2 },
    { id: "qualificacao", label: "Qualificação", icon: ListChecks },
    { id: "conhecimento", label: "Conhecimento", icon: BookOpen },
    { id: "assuntos", label: "Assuntos e passagem", icon: MessageSquareWarning },
    { id: "oportunidades", label: "Oportunidades", icon: Sparkles },
    { id: "memorias", label: "Memórias", icon: Brain },
    { id: "simulador", label: "Simulador", icon: FlaskConical },
]

/**
 * Configurações › Agente Vendedor (`sales_agent.configure`, todas as filiais): interruptor e as
 * abas da configuração da empresa. Trocar de aba com alterações não salvas pede confirmação.
 */
export function SalesAgentSettingsTab() {
    const slug = useCompanySlug()
    const router = useRouter()
    const { data: me } = useCurrentUser()
    const company = me?.empresas.find((item) => item.slug === slug)
    const settings = useSalesAgentSettings()
    useSalesAgentRealtime()
    const cards = useKnowledgeCards(Boolean(settings.data?.config.conhecimento.familiaAtributo))
    const [tab, setTab] = useState<AgentTab>("geral")
    const [pendingTab, setPendingTab] = useState<AgentTab | null>(null)
    const [dirty, setDirty] = useState(false)
    const [resetKey, setResetKey] = useState(0)
    const onDirtyChange = useCallback((value: boolean) => setDirty(value), [])

    const select = (next: AgentTab) => {
        if (next === tab) return
        if (dirty) setPendingTab(next)
        else setTab(next)
    }
    const goTo = (target: EnableTab) => {
        if (target === "ia") router.push(integrationPath("ai"))
        else if (target === "produtos") router.push(`/${slug}/produtos`)
        else select(target)
    }

    if (settings.isLoading) return <Skeleton className="h-96 w-full" />
    if (settings.isError || !settings.data) return <ErrorState title="Não foi possível carregar o Agente Atendente" description={apiErrorMessage(settings.error, "Tente novamente.")} onRetry={() => void settings.refetch()} />
    const data = settings.data
    const hasSuperior = (cards.data?.fichas ?? []).some((card) => card.ativa && card.familiaSuperior)

    return (
        <div className="space-y-4">
            <AgentToggleCard data={data} onGoTo={goTo} />
            <IntegrationTabs
                tabs={TABS}
                active={tab}
                onSelect={select}
                pendingTab={pendingTab}
                onConfirmDiscard={() => {
                    if (pendingTab) setTab(pendingTab)
                    setPendingTab(null)
                    setDirty(false)
                    setResetKey((value) => value + 1)
                }}
                onCancelDiscard={() => setPendingTab(null)}
                label="Seções do Agente Atendente"
                idPrefix="sales-agent"
            >
                <div key={`${tab}-${resetKey}`} className="space-y-4">
                    {tab === "geral" && <GeneralSection saved={data.config.geral} companyName={company?.nome ?? ""} onDirtyChange={onDirtyChange} />}
                    {tab === "qualificacao" && <QualificationSection saved={data.config.qualificacao} attributes={data.atributos} onDirtyChange={onDirtyChange} />}
                    {tab === "conhecimento" && <KnowledgeSection saved={data.config.conhecimento} attributes={data.atributos} aiAvailable={data.ia.available} onDirtyChange={onDirtyChange} />}
                    {tab === "assuntos" && <TopicsSection saved={data.config.assuntos} onDirtyChange={onDirtyChange} estoque={data.estoque} />}
                    {tab === "oportunidades" && <OpportunitiesSection saved={data.config.oportunidades} attributes={data.atributos} segments={data.segmentos} hasSuperiorFamily={hasSuperior} onDirtyChange={onDirtyChange} />}
                    {tab === "memorias" && (
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-base">Memórias da empresa</CardTitle>
                                <CardDescription>Instruções permanentes que o agente desta empresa segue (além das globais da integração). Clique para ver o texto completo.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <MemoryList source={{ queryKey: salesAgentKeys.memories(slug), basePath: `/${slug}/settings/sales-agent/memories` }} canEdit emptyTitle="Nenhuma memória da empresa" emptyDescription="Ex.: “Não atendemos frota acima de 50 veículos pelo WhatsApp.”" />
                            </CardContent>
                        </Card>
                    )}
                    {tab === "simulador" && <SimulatorTab config={data.config} aiAvailable={data.ia.available} aiReason={data.ia.reason} />}
                </div>
            </IntegrationTabs>
        </div>
    )
}
