"use client"

import { motion } from "framer-motion"
import { Coins, Settings2 } from "lucide-react"
import { DetailHeader } from "@/features/integrations/components/detail/DetailHeader"
import { DefaultIntegrationSections, type DefaultIntegrationSectionsProps } from "@/features/integrations/components/detail/DefaultIntegrationSections"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { integrationTabBase, useUrlTab } from "@/features/integrations/components/tabs/useUrlTab"
import { MetaPricingCard } from "./MetaPricingCard"
import { META_TABS, type MetaTab } from "./meta-tabs"

const TABS: readonly IntegrationTabDef<MetaTab>[] = [
    { id: "geral", label: "Geral", icon: Settings2 },
    { id: "custos", label: "Custos", icon: Coins },
]

/**
 * Página da integração Meta em abas (ZC-45): Geral (webhook, versão da Graph API, mídia recebida) e Custos (preços por
 * mensagem da Meta no Brasil). Trocar de aba com alterações não salvas no Geral pede descarte.
 */
export function MetaEditorForm(props: DefaultIntegrationSectionsProps & { onSave: () => Promise<boolean> }) {
    const { def, data, dirty, readOnly, onSave, onUndo } = props
    const { tab, requestTab, pendingTab, confirmDiscard, cancelDiscard } = useUrlTab<MetaTab>(integrationTabBase(def.id), META_TABS.map((item) => item.id), "geral", dirty, onUndo)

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
            <IntegrationTabs tabs={TABS} active={tab} onSelect={requestTab} pendingTab={pendingTab} onConfirmDiscard={confirmDiscard} onCancelDiscard={cancelDiscard} label="Seções da Meta" idPrefix="meta">
                {tab === "geral" && <DefaultIntegrationSections {...props} />}
                {tab === "custos" && <MetaPricingCard readOnly={readOnly} />}
            </IntegrationTabs>
        </motion.form>
    )
}
