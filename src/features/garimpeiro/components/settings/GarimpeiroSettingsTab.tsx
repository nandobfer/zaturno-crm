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
import { GARIMPEIRO_TAB_LABELS, GARIMPEIRO_TABS, type GarimpeiroTab } from "../../constants"
import { useGarimpeiroSettings } from "../../hooks/useGarimpeiro"
import { ClassesSection } from "./ClassesSection"
import { GarimpeiroToggleCard } from "./GarimpeiroToggleCard"
import { IndicationSection } from "./IndicationSection"
import { RepurchaseSection } from "./RepurchaseSection"
import { SignalsSection } from "./SignalsSection"

const TABS: IntegrationTabDef<GarimpeiroTab>[] = [
    { id: "sinais", label: GARIMPEIRO_TAB_LABELS.sinais, icon: SlidersHorizontal },
    { id: "classes", label: GARIMPEIRO_TAB_LABELS.classes, icon: Gem },
    { id: "recompra", label: GARIMPEIRO_TAB_LABELS.recompra, icon: RefreshCcw },
    { id: "indicacao", label: GARIMPEIRO_TAB_LABELS.indicacao, icon: Link2 },
]

/**
 * Configurações › Agente Garimpeiro (`garimpeiro.configure`, todas as filiais): interruptor no topo e
 * as abas Sinais e pesos, Classes, Recompra e Indicação (mesmo padrão do Agente Vendedor). Trocar de
 * aba com alterações não salvas pede confirmação. Cada aba no caminho (`/{empresa}/configuracoes/garimpeiro/<aba>`, ZC-27).
 */
export function GarimpeiroSettingsTab({ secao }: { secao: string | null }) {
    const settings = useGarimpeiroSettings()
    const slug = useCompanySlug()
    const route = useTabRoute<GarimpeiroTab>(settingsPath(slug, "garimpeiro"), GARIMPEIRO_TABS, secao)
    const tab = route.active
    const [dirty, setDirty] = useState(false)
    const onDirtyChange = useCallback((value: boolean) => setDirty(value), [])
    const { select, pendingTab, confirmDiscard, cancelDiscard } = useGuardedTab(route, dirty, () => setDirty(false))

    if (settings.isLoading || !tab) return <Skeleton shape="rect" className="h-96" />
    if (settings.isError || !settings.data) return <ErrorState title="Não foi possível carregar o Agente Garimpeiro" description={apiErrorMessage(settings.error, "Tente novamente.")} onRetry={() => void settings.refetch()} />
    const data = settings.data

    return (
        <div className="space-y-4">
            <GarimpeiroToggleCard data={data} onGoTo={select} />
            <IntegrationTabs
                tabs={TABS}
                active={tab}
                onSelect={select}
                pendingTab={pendingTab}
                onConfirmDiscard={confirmDiscard}
                onCancelDiscard={cancelDiscard}
                label="Seções do Agente Garimpeiro"
                idPrefix="garimpeiro"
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
