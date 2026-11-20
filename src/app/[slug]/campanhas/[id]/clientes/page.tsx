import { Suspense } from "react"
import type { Metadata } from "next"
import { Skeleton } from "@/components/zaturno/skeleton"
import { CampaignClientsView } from "@/features/campaigns/components/clients/CampaignClientsView"

export const metadata: Metadata = { title: "Clientes da campanha" }

export default async function CampanhaClientesPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    return (
        <Suspense fallback={<Skeleton shape="rect" className="h-[480px]" />}>
            <CampaignClientsView id={id} />
        </Suspense>
    )
}
