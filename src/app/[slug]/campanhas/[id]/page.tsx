import { Suspense } from "react"
import type { Metadata } from "next"
import { Skeleton } from "@/components/zaturno/skeleton"
import { CampaignEditor } from "@/features/campaigns/components/CampaignEditor"

export const metadata: Metadata = { title: "Campanha" }

export default async function CampanhaPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    return (
        <Suspense fallback={<Skeleton shape="rect" className="h-[480px]" />}>
            <CampaignEditor id={id} />
        </Suspense>
    )
}
