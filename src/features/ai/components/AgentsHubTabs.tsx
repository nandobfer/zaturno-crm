"use client"

import type { ComponentType } from "react"
import { AlignLeft, AudioLines, Award, Bot, FileSearch, MessagesSquare, Pickaxe, Receipt } from "lucide-react"
import type { AiHubTab, AiHubTabProps } from "@nandobfer/integracoes/ia/react"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { AssistantFeatureTab } from "@/features/assistant/components/settings/AssistantFeatureTab"
import { AI_TAB_LABELS, type AiTab } from "../constants"
import { ClassificadorFeatureTab } from "./classificador/ClassificadorFeatureTab"
import { AiCostsPanel } from "./costs/AiCostsPanel"
import { GarimpeiroFeatureTab } from "./garimpeiro/GarimpeiroFeatureTab"
import { KnowledgeReadingFeatureTab } from "./knowledge-reading/KnowledgeReadingFeatureTab"
import { SalesAgentFeatureTab } from "./sales-agent/SalesAgentFeatureTab"
import { SummaryFeatureTab } from "./summary/SummaryFeatureTab"
import { TranscriptionFeatureTab } from "./transcription/TranscriptionFeatureTab"

type FeatureTab = ComponentType<{ onDirtyChange: (dirty: boolean) => void; readOnly: boolean }>

/** Aba de agente: só lê sem `integrations.ai.edit` (a decisão é do servidor; aqui é só a tela). */
function withEditPermission(Tab: FeatureTab): ComponentType<AiHubTabProps> {
    function AgentTab({ onDirtyChange }: AiHubTabProps) {
        const { can } = usePermissions()
        return <Tab onDirtyChange={onDirtyChange} readOnly={!can("integrations.ai.edit")} />
    }
    AgentTab.displayName = `AgentTab(${Tab.displayName ?? Tab.name})`
    return AgentTab
}

const TAB_PARTS: Record<AiTab, { icon: AiHubTab["icon"]; component: ComponentType<AiHubTabProps> }> = {
    "agente-vendedor": { icon: Bot, component: withEditPermission(SalesAgentFeatureTab) },
    "agente-classificador": { icon: Award, component: withEditPermission(ClassificadorFeatureTab) },
    "agente-garimpeiro": { icon: Pickaxe, component: withEditPermission(GarimpeiroFeatureTab) },
    assistente: { icon: MessagesSquare, component: withEditPermission(AssistantFeatureTab) },
    resumo: { icon: AlignLeft, component: withEditPermission(SummaryFeatureTab) },
    transcricao: { icon: AudioLines, component: withEditPermission(TranscriptionFeatureTab) },
    "leitura-documentos": { icon: FileSearch, component: withEditPermission(KnowledgeReadingFeatureTab) },
    custos: { icon: Receipt, component: () => <AiCostsPanel /> },
}

/**
 * Abas da página "Agentes" (ZC-75, hub `ai` do módulo `/ia`): uma por agente do Zaturno, na ordem de `AI_TABS` (a
 * primeira é a padrão), e o painel "Custos por agente". O atalho para "Provedores de IA" vem da biblioteca.
 */
export function agentsHubTabs(tabs: readonly AiTab[]): AiHubTab[] {
    return tabs.map((id) => ({ id, label: AI_TAB_LABELS[id], ...TAB_PARTS[id] }))
}
