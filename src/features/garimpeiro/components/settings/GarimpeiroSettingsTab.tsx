"use client"

import { useCallback, useState } from "react"
import { Gem, Link2, RefreshCcw, SlidersHorizontal } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { IntegrationTabs, type IntegrationTabDef } from "@/features/integrations/components/tabs/IntegrationTabs"
import { GARIMPEIRO_TAB_LABELS, type GarimpeiroTab } from "../../constants"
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
 * aba com alterações não salvas pede confirmação.
 */
export function GarimpeiroSettingsTab() {
    const settings = useGarimpeiroSettings()
    const [tab, setTab] = useState<GarimpeiroTab>("sinais")
    const [pendingTab, setPendingTab] = useState<GarimpeiroTab | null>(null)
    const [dirty, setDirty] = useState(false)
    const [resetKey, setResetKey] = useState(0)
    const onDirtyChange = useCallback((value: boolean) => setDirty(value), [])
    const select = (next: GarimpeiroTab) => {
        if (next === tab) return
        if (dirty) setPendingTab(next)
        else setTab(next)
    }

    if (settings.isLoading) return <Skeleton shape="rect" className="h-96" />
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
                onConfirmDiscard={() => {
                    if (pendingTab) setTab(pendingTab)
                    setPendingTab(null)
                    setDirty(false)
                    setResetKey((value) => value + 1)
                }}
                onCancelDiscard={() => setPendingTab(null)}
                label="Seções do Agente Garimpeiro"
                idPrefix="garimpeiro"
            >
                <div key={`${tab}-${resetKey}`} className="space-y-4">
                    {tab === "sinais" && <SignalsSection settings={data} onDirtyChange={onDirtyChange} />}
                    {tab === "classes" && <ClassesSection settings={data} onDirtyChange={onDirtyChange} />}
                    {tab === "recompra" && <RepurchaseSection settings={data} onDirtyChange={onDirtyChange} />}
                    {tab === "indicacao" && <IndicationSection settings={data} />}
                </div>
            </IntegrationTabs>
        </div>
    )
}
