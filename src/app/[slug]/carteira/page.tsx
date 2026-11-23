import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { PortfolioView } from "@/features/portfolio/components/PortfolioView"

export const metadata: Metadata = { title: PAGE_TITLES.portfolio }

export default function CarteiraPage() {
    return <PortfolioView aba={null} />
}
