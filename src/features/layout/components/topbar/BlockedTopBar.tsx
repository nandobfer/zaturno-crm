"use client"

import { ViewAsBanner } from "@/features/view-as/components/ViewAsBanner"
import { ViewAsSelector } from "@/features/view-as/components/ViewAsSelector"
import { useViewAsShell } from "@/features/view-as/hooks/useViewAsShell"
import { TopBar } from "./TopBar"

/**
 * Cabeçalho padrão das telas de bloqueio (sem CRM, acesso não liberado, 404), #225: a mesma barra da
 * casca, sem menu lateral. Por ela a pessoa troca o tipo de visualização, sai da simulação ou da conta.
 */
export function BlockedTopBar() {
    const viewAs = useViewAsShell()
    return (
        <div data-testid="blocked-top-bar" className="shrink-0">
            <ViewAsBanner needsBranch={viewAs.needsBranch} onChooseBranch={viewAs.chooseBranch} />
            <TopBar actions={viewAs.canSimulate ? <ViewAsSelector menu={viewAs.menu} currentSlug={viewAs.currentSlug} /> : undefined} />
        </div>
    )
}
