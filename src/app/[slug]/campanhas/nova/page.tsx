import { Suspense } from "react"
import type { Metadata } from "next"
import { Skeleton } from "@/components/zaturno/skeleton"
import { CampaignEditor } from "@/features/campaigns/components/CampaignEditor"

export const metadata: Metadata = { title: "Nova campanha" }

export default function NovaCampanhaPage() {
    return (
        <Suspense fallback={<Skeleton shape="rect" className="h-[480px]" />}>
            <CampaignEditor />
        </Suspense>
    )
}
