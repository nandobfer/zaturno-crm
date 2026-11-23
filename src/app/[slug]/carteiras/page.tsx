import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { PortfoliosView } from "@/features/portfolios/components/PortfoliosView"

export const metadata: Metadata = { title: PAGE_TITLES.portfolios }

/** Carteiras: redireciona para a primeira aba (ou a do endereço antigo `?aba=`, ZC-27). */
export default function CarteirasPage() {
    return <PortfoliosView />
}
