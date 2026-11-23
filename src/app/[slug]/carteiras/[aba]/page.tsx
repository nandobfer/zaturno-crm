import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { PortfoliosView } from "@/features/portfolios/components/PortfoliosView"

export const metadata: Metadata = { title: PAGE_TITLES.portfolios }

/** Uma aba da tela Carteiras (`/{empresa}/carteiras/coberturas`, ZC-27). */
export default async function CarteirasAbaPage({ params }: { params: Promise<{ aba: string }> }) {
    const { aba } = await params
    return <PortfoliosView aba={aba} />
}
