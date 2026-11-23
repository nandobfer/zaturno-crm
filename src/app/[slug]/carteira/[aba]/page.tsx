import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { PortfolioView } from "@/features/portfolio/components/PortfolioView"

export const metadata: Metadata = { title: PAGE_TITLES.portfolio }

/** Uma aba da Minha carteira (`/{empresa}/carteira/bolsao`, ZC-27). */
export default async function CarteiraAbaPage({ params }: { params: Promise<{ aba: string }> }) {
    const { aba } = await params
    return <PortfolioView aba={aba} />
}
