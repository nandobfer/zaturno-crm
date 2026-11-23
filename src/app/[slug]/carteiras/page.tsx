import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { PortfoliosView } from "@/features/portfolios/components/PortfoliosView"

export const metadata: Metadata = { title: PAGE_TITLES.portfolios }

export default function CarteirasPage() {
    return <PortfoliosView aba={null} />
}
