import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { VisitsView } from "@/features/visits/components/VisitsView"

export const metadata: Metadata = { title: PAGE_TITLES.visits }

export default function VisitasPage() {
    return <VisitsView />
}
