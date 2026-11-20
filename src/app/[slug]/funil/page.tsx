import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { FunnelView } from "@/features/funnel/components/FunnelView"

export const metadata: Metadata = { title: PAGE_TITLES.funnel }

export default function FunilPage() {
    return <FunnelView />
}
