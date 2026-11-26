"use client"

import { useCallback, useState } from "react"
import { Gem, Link2, RefreshCcw, SlidersHorizontal } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useGuardedTab, useTabRoute } from "@/features/layout/tabs/useTabRoute"
import { settingsPath } from "@/features/settings/tabs"
import { CLASSIFICADOR_TAB_LABELS, CLASSIFICADOR_TABS, type ClassificadorTab } from "../../constants"
import { useClassificadorSettings } from "../../hooks/useClassificador"
import { ClassesSection } from "./ClassesSection"
import { ClassificadorToggleCard } from "./ClassificadorToggleCard"
import { IndicationSection } from "./IndicationSection"
import { RepurchaseSection } from "./RepurchaseSection"
import { SignalsSection } from "./SignalsSection"

const TABS: IntegrationTabDef<ClassificadorTab>[] = [
    { id: "sinais", label: CLASSIFICADOR_TAB_LABELS.sinais, icon: SlidersHorizontal },
    { id: "classes", label: CLASSIFICADOR_TAB_LABELS.classes, icon: Gem },
    { id: "recompra", label: CLASSIFICADOR_TAB_LABELS.recompra, icon: RefreshCcw },
    { id: "indicacao", label: CLASSIFICADOR_TAB_LABELS.indicacao, icon: Link2 },
]

/**
 * Configurações › Agente Classificador (`classificador.configure`, todas as filiais): interruptor no topo e
 * as abas Sinais e pesos, Classes, Recompra e Indicação (mesmo padrão do Agente Vendedor). Trocar de
 * aba com alterações não salvas pede confirmação. Cada aba no caminho (`/{empresa}/configuracoes/classificador/<aba>`, ZC-27).
 */
export function ClassificadorSettingsTab() {
    const settings = useClassificadorSettings()
    const slug = useCompanySlug()
    const route = useTabRoute<ClassificadorTab>(settingsPath(slug, "classificador"), CLASSIFICADOR_TABS)
    const tab = route.active
    const [dirty, setDirty] = useState(false)
    const onDirtyChange = useCallback((value: boolean) => setDirty(value), [])
    const { select, pendingTab, confirmDiscard, cancelDiscard } = useGuardedTab(route, dirty, () => setDirty(false))

    if (settings.isLoading || !tab) return <Skeleton shape="rect" className="h-96" />
    if (settings.isError || !settings.data) return <ErrorState title="Não foi possível carregar o Agente Classificador" description={apiErrorMessage(settings.error, "Tente novamente.")} onRetry={() => void settings.refetch()} />
    const data = settings.data

    return (
        <div className="space-y-4">
            <ClassificadorToggleCard data={data} onGoTo={select} />
            <IntegrationTabs
                tabs={TABS}
                active={tab}
                onSelect={select}
                pendingTab={pendingTab}
                onConfirmDiscard={confirmDiscard}
                onCancelDiscard={cancelDiscard}
                label="Seções do Agente Classificador"
                idPrefix="classificador"
            >
                <div key={tab} className="space-y-4">
                    {tab === "sinais" && <SignalsSection settings={data} onDirtyChange={onDirtyChange} />}
                    {tab === "classes" && <ClassesSection settings={data} onDirtyChange={onDirtyChange} />}
                    {tab === "recompra" && <RepurchaseSection settings={data} onDirtyChange={onDirtyChange} />}
                    {tab === "indicacao" && <IndicationSection settings={data} />}
                </div>
            </IntegrationTabs>
        </div>
    )
}
