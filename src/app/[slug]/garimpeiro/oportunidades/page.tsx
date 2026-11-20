import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { OpportunitiesView } from "@/features/garimpeiro/components/opportunities/OpportunitiesView"

export const metadata: Metadata = { title: PAGE_TITLES.opportunities }

export default function OportunidadesPage() {
    return <OpportunitiesView />
}
