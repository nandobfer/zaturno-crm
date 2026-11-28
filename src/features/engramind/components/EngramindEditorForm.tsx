"use client"

import { motion } from "framer-motion"
import { Brain, Network, Settings2 } from "lucide-react"
import { DetailHeader, type IntegrationEditorFormProps } from "@nandobfer/integracoes/react"
import { DefaultIntegrationSections } from "@/features/integrations/components/detail/DefaultIntegrationSections"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { integrationTabBase, useUrlTab } from "@/features/integrations/components/tabs/useUrlTab"
import { EngramindStatusPanel } from "./EngramindStatusPanel"
import { EngramindMemoriesTab } from "./memories/EngramindMemoriesTab"
import { ENGRAMIND_TABS, type EngramindTab } from "../constants"

const TABS: readonly IntegrationTabDef<EngramindTab>[] = [
    { id: "geral", label: "Geral", icon: Settings2 },
    { id: "rede", label: "Rede de memórias", icon: Network },
    { id: "memorias", label: "Memórias", icon: Brain },
]

/**
 * Página da integração Engramind em abas: Geral (URL base, URL pública e token do app), Rede de memórias
 * (configuração automática, estado do contexto e pendências) e Memórias (a rede do app inteiro, só leitura, ZC-71). Trocar de aba com alterações não salvas
 * pede descarte.
 */
export function EngramindEditorForm(props: IntegrationEditorFormProps) {
    const { def, data, dirty, readOnly, onSave, onUndo } = props
    const { tab, requestTab, pendingTab, confirmDiscard, cancelDiscard } = useUrlTab<EngramindTab>(integrationTabBase(def.id), ENGRAMIND_TABS.map((item) => item.id), "geral", dirty, onUndo)

    return (
        <motion.div
            key="form"
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="flex min-w-0 flex-col gap-6"
        >
            <DetailHeader def={def} data={data} hasAnySecret={def.secretFields.length > 0} />
            <IntegrationTabs
                tabs={TABS}
                active={tab}
                onSelect={requestTab}
                pendingTab={pendingTab}
                onConfirmDiscard={confirmDiscard}
                onCancelDiscard={cancelDiscard}
                label="Seções do Engramind"
                idPrefix="engramind"
            >
                {tab === "geral" && (
                    <form
                        className="flex min-w-0 flex-col gap-6"
                        onSubmit={(event) => {
                            event.preventDefault()
                            if (dirty && !readOnly) void onSave()
                        }}
                    >
                        <DefaultIntegrationSections {...props} />
                    </form>
                )}
                {tab === "rede" && <EngramindStatusPanel readOnly={readOnly} />}
                {/* Fora do formulário: a rede da lib tem campos e botões próprios. */}
                {tab === "memorias" && <EngramindMemoriesTab configured={Boolean(data.secrets.appToken?.configured && data.publicValues.baseUrl)} />}
            </IntegrationTabs>
        </motion.div>
    )
}
