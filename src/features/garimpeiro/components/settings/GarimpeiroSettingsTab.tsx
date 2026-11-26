"use client"

import { Ban, Brain, History, Target } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { AgentMemoryUniverseCard } from "@/features/engramind/components/AgentMemoryUniverseCard"
import { useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { settingsPath } from "@/features/settings/tabs"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { GARIMPEIRO_SETTINGS_TAB_LABELS, GARIMPEIRO_SETTINGS_TABS, type GarimpeiroSettingsTab as SubTab } from "../../constants"
import { useGarimpeiroRealtime, useGarimpeiroSettings } from "../../hooks/useGarimpeiro"
import { GarimpeiroRunsList } from "../runs/GarimpeiroRunsList"
import { CriteriaList } from "./CriteriaList"
import { DisqualificationActionField } from "./DisqualificationActionField"
import { DisqualifiedLeadsList } from "./DisqualifiedLeadsList"
import { GarimpeiroToggleCard } from "./GarimpeiroToggleCard"
import { ReasonsList } from "./ReasonsList"
import { TargetFields } from "./TargetFields"

const TABS: IntegrationTabDef<SubTab>[] = [
    { id: "empresa-alvo", label: GARIMPEIRO_SETTINGS_TAB_LABELS["empresa-alvo"], icon: Target },
    { id: "desqualificacao", label: GARIMPEIRO_SETTINGS_TAB_LABELS.desqualificacao, icon: Ban },
    { id: "memoria", label: GARIMPEIRO_SETTINGS_TAB_LABELS.memoria, icon: Brain },
    { id: "execucoes", label: GARIMPEIRO_SETTINGS_TAB_LABELS.execucoes, icon: History },
]

const MEMORY_MESSAGES = { "network.agentEmpty": "Nenhuma memória ainda. O agente grava aqui o que aprende sobre o mercado da empresa a cada execução." }

/**
 * Configurações › Agente Garimpeiro (ZC-50): interruptor com as pendências no topo e as sub-abas Empresa alvo ideal,
 * Desqualificação, Memória e Execuções, cada uma no caminho (`/{empresa}/configuracoes/garimpeiro/<aba>`). Ver:
 * `garimpeiro.view`; configurar: `garimpeiro.configure` com todas as filiais (o servidor confere).
 */
export function GarimpeiroSettingsTab() {
    const settings = useGarimpeiroSettings()
    const slug = useCompanySlug()
    const { can } = usePermissions()
    const canEdit = can("garimpeiro.configure")
    const route = useTabRoute<SubTab>(settingsPath(slug, "garimpeiro"), GARIMPEIRO_SETTINGS_TABS)
    const tab = route.active
    useGarimpeiroRealtime()

    if (settings.isLoading || !tab) return <Skeleton shape="rect" className="h-96" />
    if (settings.isError || !settings.data) return <ErrorState title="Não foi possível carregar o Agente Garimpeiro" description={apiErrorMessage(settings.error, "Tente novamente.")} onRetry={() => void settings.refetch()} />
    const data = settings.data

    return (
        <div className="space-y-4">
            <GarimpeiroToggleCard data={data} canConfigure={canEdit} onGoTo={route.go} />
            <IntegrationTabs tabs={TABS} active={tab} onSelect={route.go} pendingTab={null} onConfirmDiscard={() => undefined} onCancelDiscard={() => undefined} label="Seções do Agente Garimpeiro" idPrefix="garimpeiro">
                <div key={tab} className="space-y-4">
                    {tab === "empresa-alvo" && (
                        <>
                            <CriteriaList data={data} canEdit={canEdit} />
                            <TargetFields data={data} canEdit={canEdit} />
                        </>
                    )}
                    {tab === "desqualificacao" && (
                        <>
                            <DisqualificationActionField data={data} canEdit={canEdit} />
                            <ReasonsList canEdit={canEdit} />
                            <DisqualifiedLeadsList />
                        </>
                    )}
                    {tab === "memoria" && (
                        <AgentMemoryUniverseCard
                            scopeRef={{ area: "empresa", slug, scope: { kind: "garimpeiro" } }}
                            agent="garimpeiro"
                            title="Memórias do agente"
                            description="O que o Agente Garimpeiro aprendeu sobre o mercado desta empresa. As memórias globais aparecem só para consulta."
                            allowCreate={canEdit}
                            readOnly={!canEdit}
                            messages={MEMORY_MESSAGES}
                        />
                    )}
                    {tab === "execucoes" && <GarimpeiroRunsList scope={{ kind: "empresa", slug }} guideId="garimpeiro.execucoes" />}
                </div>
            </IntegrationTabs>
        </div>
    )
}
