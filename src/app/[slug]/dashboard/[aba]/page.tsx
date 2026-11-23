import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { DashboardScreen } from "@/features/dashboard/components/DashboardScreen"

export const metadata: Metadata = { title: PAGE_TITLES.dashboard }

/** Uma aba do dashboard (`/{empresa}/dashboard/resultados`, ZC-27); aba que o cargo não vê redireciona. */
export default async function DashboardAbaPage({ params }: { params: Promise<{ slug: string; aba: string }> }) {
    const { slug, aba } = await params
    return <DashboardScreen slug={slug} aba={aba} />
}
