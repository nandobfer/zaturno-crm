"use client"

import { useSearchParams } from "next/navigation"
import { Megaphone } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useCampaign } from "../hooks/useCampaign"
import { useCampaignsRealtime } from "../hooks/useCampaignsRealtime"
import { ChangeReview } from "./change/ChangeReview"
import { CampaignReview } from "./review/CampaignReview"
import { CampaignWizard } from "./wizard/CampaignWizard"

/**
 * Tela de campanha: nova (`?oferta=` pré-seleciona a oferta), edição (Rascunho/Agendada),
 * revisão de aprovação (Aguardando aprovação) ou leitura (demais status). Desde o #293: `?editar=1`
 * abre a edição de quem submeteu (em aprovação) e a alteração de campanha em andamento;
 * `?alteracao=revisar` abre a aprovação da alteração pendente.
 */
export function CampaignEditor({ id }: { id?: string }) {
    const searchParams = useSearchParams()
    const { data, isLoading, isError, error, refetch } = useCampaign(id)
    useCampaignsRealtime()

    if (!id) return <CampaignWizard campaign={null} initialOfferId={searchParams?.get("oferta")} />
    if (isLoading) return (
            <div aria-busy="true">
                <Skeleton shape="rect" className="h-[480px]" />
            </div>
        )
    if (isError) {
        const status = (error as { response?: { status?: number } } | null)?.response?.status
        if (status === 404) return <EmptyState icon={Megaphone} title="Campanha não encontrada" description="Ela não existe ou está fora do seu escopo." />
        return <ErrorState title="Não foi possível carregar a campanha" onRetry={() => void refetch()} />
    }
    if (!data) return null
    const editing = searchParams?.get("editar") === "1"
    if (searchParams?.get("alteracao") === "revisar" && data.alteracao) return <ChangeReview campaign={data} change={data.alteracao} />
    if (data.status === "aguardando_aprovacao" && !(editing && data.modoEdicao === "completo")) return <CampaignReview campaign={data} />
    return <CampaignWizard key={`${data.id}-${data.status}-${editing ? "editar" : "ver"}`} campaign={data} editing={editing} />
}
