"use client"

import { motion } from "framer-motion"
import { Network, Settings2 } from "lucide-react"
import { DetailHeader } from "@/features/integrations/components/detail/DetailHeader"
import { DefaultIntegrationSections, type DefaultIntegrationSectionsProps } from "@/features/integrations/components/detail/DefaultIntegrationSections"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { integrationTabBase, useUrlTab } from "@/features/integrations/components/tabs/useUrlTab"
import { EngramindStatusPanel } from "./EngramindStatusPanel"
import { ENGRAMIND_TABS, type EngramindTab } from "../constants"

const TABS: readonly IntegrationTabDef<EngramindTab>[] = [
    { id: "geral", label: "Geral", icon: Settings2 },
    { id: "rede", label: "Rede de memórias", icon: Network },
]

/**
 * Página da integração Engramind em abas: Geral (URL base, URL pública e token do app) e Rede de memórias
 * (configuração automática, estado do contexto e pendências). Trocar de aba com alterações não salvas
 * pede descarte.
 */
export function EngramindEditorForm(props: DefaultIntegrationSectionsProps & { onSave: () => Promise<boolean> }) {
    const { def, data, dirty, readOnly, onSave, onUndo } = props
    const { tab, requestTab, pendingTab, confirmDiscard, cancelDiscard } = useUrlTab<EngramindTab>(integrationTabBase(def.id), ENGRAMIND_TABS.map((item) => item.id), "geral", dirty, onUndo)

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
                if (tab === "geral" && dirty && !readOnly) void onSave()
            }}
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
                {tab === "geral" && <DefaultIntegrationSections {...props} />}
                {tab === "rede" && <EngramindStatusPanel readOnly={readOnly} />}
            </IntegrationTabs>
        </motion.form>
    )
}
