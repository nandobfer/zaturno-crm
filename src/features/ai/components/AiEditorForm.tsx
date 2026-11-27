"use client"

import { useState, type Dispatch, type SetStateAction } from "react"
import { motion } from "framer-motion"
import { AlignLeft, AudioLines, BrainCircuit, Bot, FileSearch, MessagesSquare, Award, Pickaxe, Receipt } from "lucide-react"
import type { IntegrationDef } from "@/lib/integrations/catalog"
import type { IntegrationDetailDto } from "@/features/integrations/types"
import { DetailActions } from "@/features/integrations/components/detail/DetailActions"
import { DetailHeader } from "@/features/integrations/components/detail/DetailHeader"
import type { Draft } from "@/features/integrations/components/detail/draft"
import { GeneralCard } from "@/features/integrations/components/detail/GeneralCard"
import { IntegrationList } from "@/features/integrations/components/IntegrationList"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { integrationTabBase, useUrlTab } from "@/features/integrations/components/tabs/useUrlTab"
import { AI_TAB_LABELS, AI_TABS, type AiTab } from "../constants"
import { useAiFeatureRealtime } from "../hooks/useAi"
import { SalesAgentFeatureTab } from "./sales-agent/SalesAgentFeatureTab"
import { SummaryFeatureTab } from "./summary/SummaryFeatureTab"
import { ClassificadorFeatureTab } from "./classificador/ClassificadorFeatureTab"
import { GarimpeiroFeatureTab } from "./garimpeiro/GarimpeiroFeatureTab"
import { TranscriptionFeatureTab } from "./transcription/TranscriptionFeatureTab"
import { KnowledgeReadingFeatureTab } from "./knowledge-reading/KnowledgeReadingFeatureTab"
import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"
import { AssistantFeatureTab } from "@/features/assistant/components/settings/AssistantFeatureTab"
import { AiCostsPanel } from "./costs/AiCostsPanel"

interface AiEditorFormProps {
    def: IntegrationDef
    data: IntegrationDetailDto
    draft: Draft
    setDraft: Dispatch<SetStateAction<Draft>>
    dirty: boolean
    readOnly: boolean
    pending: boolean
    onSave: () => Promise<boolean>
    onUndo: () => void
}

const TABS: IntegrationTabDef<AiTab>[] = [
    { id: "provedores", label: "Provedores", icon: BrainCircuit },
    { id: "custos", label: AI_TAB_LABELS.custos, icon: Receipt },
    { id: "agente-vendedor", label: SALES_AGENT_NAME, icon: Bot },
    { id: "agente-classificador", label: "Agente Classificador", icon: Award },
    { id: "agente-garimpeiro", label: "Agente Garimpeiro", icon: Pickaxe },
    { id: "assistente", label: "Agente Assistente", icon: MessagesSquare },
    { id: "resumo", label: "Resumo", icon: AlignLeft },
    { id: "transcricao", label: "Transcrição de áudio", icon: AudioLines },
    { id: "leitura-documentos", label: "Leitura de documentos", icon: FileSearch },
]

/**
 * Página "Inteligência artificial" (`/administracao/integracoes/ai`): a aba Provedores (Gemini,
 * OpenAI, Anthropic, DeepSeek, OpenCode e o JEV, de decisão estruturada), primeira e padrão, e uma aba por uso de IA. Cópia do hub de IA do my-tasks.
 */
export function AiEditorForm({ def, data, draft, setDraft, dirty, readOnly, pending, onSave, onUndo }: AiEditorFormProps) {
    useAiFeatureRealtime()
    const [tabDirty, setTabDirty] = useState(false)
    const [resetKey, setResetKey] = useState(0)
    const { tab, requestTab, pendingTab, confirmDiscard, cancelDiscard } = useUrlTab<AiTab>(integrationTabBase(def.id), AI_TABS, "provedores", dirty || tabDirty, () => {
        onUndo()
        setTabDirty(false)
        setResetKey((value) => value + 1)
    })

    return (
        <motion.form
            key="form"
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="flex min-w-0 flex-col gap-6"
            onSubmit={(event) => {
                event.preventDefault()
                if (tab === "provedores" && dirty) void onSave()
            }}
        >
            <DetailHeader def={def} data={data} hasAnySecret={false} />
            <IntegrationTabs tabs={TABS} active={tab} onSelect={requestTab} pendingTab={pendingTab} onConfirmDiscard={confirmDiscard} onCancelDiscard={cancelDiscard} label="Seções da inteligência artificial" idPrefix="ai">
                {tab === "custos" && <AiCostsPanel />}
                {tab === "agente-vendedor" && <SalesAgentFeatureTab key={resetKey} onDirtyChange={setTabDirty} readOnly={readOnly} />}
                {tab === "agente-classificador" && <ClassificadorFeatureTab key={resetKey} onDirtyChange={setTabDirty} readOnly={readOnly} />}
                {tab === "agente-garimpeiro" && <GarimpeiroFeatureTab key={resetKey} onDirtyChange={setTabDirty} readOnly={readOnly} />}
                {tab === "assistente" && <AssistantFeatureTab key={resetKey} onDirtyChange={setTabDirty} readOnly={readOnly} />}
                {tab === "resumo" && <SummaryFeatureTab key={resetKey} onDirtyChange={setTabDirty} readOnly={readOnly} />}
                {tab === "transcricao" && <TranscriptionFeatureTab key={resetKey} onDirtyChange={setTabDirty} readOnly={readOnly} />}
                {tab === "leitura-documentos" && <KnowledgeReadingFeatureTab key={resetKey} onDirtyChange={setTabDirty} readOnly={readOnly} />}
                {tab === "provedores" && (
                    <>
                        <IntegrationList parentId="ai" />
                        <GeneralCard draft={draft} setDraft={setDraft} readOnly={readOnly} />
                        {!readOnly && <DetailActions dirty={dirty} pending={pending} onUndo={onUndo} />}
                    </>
                )}
            </IntegrationTabs>
        </motion.form>
    )
}
