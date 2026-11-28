"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Layers, Settings2, Users } from "lucide-react"
import { DetailHeader, type IntegrationEditorFormProps } from "@nandobfer/integracoes/react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { integrationTabBase, useUrlTab } from "@/features/integrations/components/tabs/useUrlTab"
import { PERFIX_TABS, type PerfixTab } from "../constants"
import { usePerfixOverview } from "../hooks/usePerfix"
import { PerfixRolesOverview } from "./PerfixRolesOverview"
import { PerfixScopesCard } from "./PerfixScopesCard"
import { PerfixVersionCard } from "./PerfixVersionCard"
import { SignupSettingsCard } from "./SignupSettingsCard"

const ICONS = { geral: Settings2, perfis: Users, escopos: Layers } as const
const TABS: readonly IntegrationTabDef<PerfixTab>[] = PERFIX_TABS.map((item) => ({ ...item, icon: ICONS[item.id] }))

/** Perfis e escopos lidos uma vez para as abas Perfis e Escopos. */
function OverviewTab({ tab }: { tab: Exclude<PerfixTab, "geral"> }) {
    const query = usePerfixOverview()
    return (
        <AnimatePresence mode="wait" initial={false}>
            {query.isLoading ? (
                <motion.div key="loading" exit={{ opacity: 0 }}>
                    <Skeleton shape="rect" height="12rem" />
                </motion.div>
            ) : query.isError || !query.data ? (
                <motion.div key="error">
                    <ErrorState title="Não foi possível carregar os perfis" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
                </motion.div>
            ) : (
                <motion.div key={tab} className="flex flex-col gap-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
                    {tab === "perfis" ? <PerfixRolesOverview overview={query.data} /> : <PerfixScopesCard scopes={query.data.escopos} />}
                </motion.div>
            )}
        </AnimatePresence>
    )
}

/**
 * Página da integração Perfix (`/administracao/integracoes/perfix/<aba>`, ZC-71) em abas: Geral (versão em uso e o
 * cadastro de novos usuários, que saiu da Autenticação), Perfis (globais e por empresa, só leitura) e Escopos. O
 * cadastro grava pela própria rota (`/api/integrations/perfix/settings`), com o salvar dele.
 */
export function PerfixEditorForm({ def, data }: IntegrationEditorFormProps) {
    const { tab, requestTab, pendingTab, confirmDiscard, cancelDiscard } = useUrlTab<PerfixTab>(integrationTabBase(def.id), PERFIX_TABS.map((item) => item.id), "geral", false, () => undefined)

    return (
        <motion.div key="form" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22, ease: "easeOut" }} className="flex min-w-0 flex-col gap-6">
            <DetailHeader def={def} data={data} hasAnySecret={false} />
            <IntegrationTabs tabs={TABS} active={tab} onSelect={requestTab} pendingTab={pendingTab} onConfirmDiscard={confirmDiscard} onCancelDiscard={cancelDiscard} label="Seções do Perfix" idPrefix="perfix">
                {tab === "geral" && (
                    <>
                        <PerfixVersionCard />
                        <SignupSettingsCard />
                    </>
                )}
                {tab !== "geral" && <OverviewTab tab={tab} />}
            </IntegrationTabs>
        </motion.div>
    )
}
