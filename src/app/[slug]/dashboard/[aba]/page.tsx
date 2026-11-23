import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { DashboardScreen } from "@/features/dashboard/components/DashboardScreen"

export const metadata: Metadata = { title: PAGE_TITLES.dashboard }

/** Uma aba do dashboard (`/{empresa}/dashboard/resultados`, ZC-27): a tela lê a aba do caminho. */
export default async function DashboardAbaPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params
    return <DashboardScreen slug={slug} />
}
