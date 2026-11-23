import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { DashboardScreen } from "@/features/dashboard/components/DashboardScreen"

export const metadata: Metadata = { title: PAGE_TITLES.dashboard }

/** Tela inicial da empresa: `/{slug}` redireciona para cá, e daqui para a aba lembrada ou a primeira (ZC-27). */
export default async function DashboardPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params
    return <DashboardScreen slug={slug} aba={null} />
}
