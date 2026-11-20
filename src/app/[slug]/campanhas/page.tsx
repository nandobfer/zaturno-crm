import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { CampaignsView } from "@/features/campaigns/components/list/CampaignsView"

export const metadata: Metadata = { title: PAGE_TITLES.campaigns }

export default function CampanhasPage() {
    return <CampaignsView />
}
