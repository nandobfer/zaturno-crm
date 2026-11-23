"use client"

import { motion } from "framer-motion"
import { BarChart3, Settings2 } from "lucide-react"
import { DetailHeader } from "@/features/integrations/components/detail/DetailHeader"
import { DefaultIntegrationSections, type DefaultIntegrationSectionsProps } from "@/features/integrations/components/detail/DefaultIntegrationSections"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { integrationTabBase, useUrlTab } from "@/features/integrations/components/tabs/useUrlTab"
import { StorageOccupancyCard } from "./StorageOccupancyCard"
import { StorageUsageCard } from "./StorageUsageCard"
import { STORAGE_TABS, type StorageTab } from "../constants"

const TABS: readonly IntegrationTabDef<StorageTab>[] = [
    { id: "geral", label: "Geral", icon: Settings2 },
    { id: "consumo", label: "Consumo", icon: BarChart3 },
]

/**
 * Página da integração Storage S3 em abas: Geral (a configuração de sempre) e Consumo (gravações e
 * acessos no período + espaço ocupado agora). Trocar de aba com alterações não salvas pede descarte.
 */
export function StorageEditorForm(props: DefaultIntegrationSectionsProps & { onSave: () => Promise<boolean> }) {
    const { def, data, dirty, readOnly, onSave, onUndo } = props
    const { tab, requestTab, pendingTab, confirmDiscard, cancelDiscard } = useUrlTab<StorageTab>(integrationTabBase(def.id), STORAGE_TABS.map((item) => item.id), "geral", dirty, onUndo)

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
                label="Seções do Storage S3"
                idPrefix="storage"
            >
                {tab === "geral" && <DefaultIntegrationSections {...props} />}
                {tab === "consumo" && (
                    <>
                        <StorageUsageCard />
                        <StorageOccupancyCard />
                    </>
                )}
            </IntegrationTabs>
        </motion.form>
    )
}
