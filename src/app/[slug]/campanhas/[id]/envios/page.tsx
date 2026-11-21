import { Suspense } from "react"
import type { Metadata } from "next"
import { Skeleton } from "@/components/zaturno/skeleton"
import { CampaignSendsView } from "@/features/campaigns/components/sends/CampaignSendsView"

export const metadata: Metadata = { title: "Envios da campanha" }

export default async function CampanhaEnviosPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    return (
        <Suspense fallback={<Skeleton shape="rect" className="h-[480px]" />}>
            <CampaignSendsView id={id} />
        </Suspense>
    )
}
