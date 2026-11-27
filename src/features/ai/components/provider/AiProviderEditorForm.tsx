"use client"

import type { Dispatch, SetStateAction } from "react"
import { motion } from "framer-motion"
import { BarChart3, Cpu, Settings2 } from "lucide-react"
import { integrationPath, type IntegrationDef, type PublicFieldValue } from "@/lib/integrations/catalog"
import type { AiProviderDef } from "@/lib/ai/providers"
import type { IntegrationDetailDto } from "@/features/integrations/types"
import { ApiDocsCard } from "@/features/integrations/components/detail/ApiDocsCard"
import { DetailActions } from "@/features/integrations/components/detail/DetailActions"
import { DetailHeader } from "@/features/integrations/components/detail/DetailHeader"
import type { Draft } from "@/features/integrations/components/detail/draft"
import { GeneralCard } from "@/features/integrations/components/detail/GeneralCard"
import { PublicFieldsCard } from "@/features/integrations/components/detail/PublicFieldsCard"
import { SecretFieldsCard } from "@/features/integrations/components/detail/SecretFieldsCard"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { integrationTabBase, useUrlTab } from "@/features/integrations/components/tabs/useUrlTab"
import { AI_PROVIDER_TABS, AI_PROVIDERS_BACK_LABEL, type AiProviderTab } from "../../constants"
import { isAiApiKeyProviderId } from "../../api-keys"
import { ApiKeysCard } from "../api-keys/ApiKeysCard"
import { AiModelsCard } from "./AiModelsCard"
import { AiUsageCard } from "./AiUsageCard"

interface AiProviderEditorFormProps {
    def: IntegrationDef
    provider: AiProviderDef
    data: IntegrationDetailDto
    draft: Draft
    setDraft: Dispatch<SetStateAction<Draft>>
    dirty: boolean
    readOnly: boolean
    pending: boolean
    onSave: () => Promise<boolean>
    onUndo: () => void
    onExplore: () => void
}

const TABS: readonly IntegrationTabDef<AiProviderTab>[] = [
    { id: "configuracao", label: "Configuração", icon: Settings2 },
    { id: "modelos", label: "Modelos", icon: Cpu },
    { id: "consumo", label: "Consumo", icon: BarChart3 },
]

/**
 * Página de um provedor de IA (`/administracao/integracoes/ai_jev`…) em abas: Configuração (campos
 * e ações), Modelos (lista do provedor) e Consumo (uso medido). Portada do Smart Desk; trocar de
 * aba com alterações não salvas pede descarte. À esquerda do título, em todas as abas, o botão "Voltar aos provedores"
 * leva à lista de provedores (`/administracao/integracoes/ai`, ZC-67).
 */
export function AiProviderEditorForm({ def, provider, data, draft, setDraft, dirty, readOnly, pending, onSave, onUndo, onExplore }: AiProviderEditorFormProps) {
    const { tab, requestTab, pendingTab, confirmDiscard, cancelDiscard } = useUrlTab<AiProviderTab>(integrationTabBase(def.id), AI_PROVIDER_TABS, "configuracao", dirty, onUndo)

    const setPublic = (key: string, value: PublicFieldValue | "") => setDraft((prev) => ({ ...prev, publicValues: { ...prev.publicValues, [key]: value } }))
    // A API key dos provedores com chaveiro é gerenciada pelo card "Chaves de API", não pelos campos privados.
    const secretFields = def.secretFields.filter((field) => !field.keyRing)
    const keyRingProvider = isAiApiKeyProviderId(provider.id) ? provider.id : null
    const regularFields = def.publicFields.filter((field) => field.kind !== "cron-jobs")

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
                if (tab === "configuracao" && dirty && !readOnly) void onSave()
            }}
        >
            <DetailHeader def={def} data={data} hasAnySecret={def.secretFields.length > 0} back={{ href: integrationPath("ai"), label: AI_PROVIDERS_BACK_LABEL }} />
            <IntegrationTabs
                tabs={TABS}
                active={tab}
                onSelect={requestTab}
                pendingTab={pendingTab}
                onConfirmDiscard={confirmDiscard}
                onCancelDiscard={cancelDiscard}
                label="Seções do provedor de IA"
                idPrefix="ai-provider"
            >
                {tab === "configuracao" && (
                    <>
                        <GeneralCard draft={draft} setDraft={setDraft} readOnly={readOnly} />
                        {keyRingProvider && <ApiKeysCard provider={keyRingProvider} providerName={provider.name} readOnly={readOnly} />}
                        <ApiDocsCard data={data} draft={draft} setDraft={setDraft} dirty={dirty} readOnly={readOnly} onExplore={onExplore} />
                        {regularFields.length > 0 && <PublicFieldsCard fields={regularFields} data={data} publicValues={draft.publicValues} setPublic={setPublic} readOnly={readOnly} />}
                        {secretFields.length > 0 && <SecretFieldsCard fields={secretFields} data={data} draft={draft} setDraft={setDraft} readOnly={readOnly} />}
                        {!readOnly && <DetailActions dirty={dirty} pending={pending} onUndo={onUndo} />}
                    </>
                )}
                {tab === "modelos" && <AiModelsCard provider={provider.id} dirty={dirty} />}
                {tab === "consumo" && <AiUsageCard provider={provider.id} />}
            </IntegrationTabs>
        </motion.form>
    )
}
