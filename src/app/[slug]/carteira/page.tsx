import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { PortfolioView } from "@/features/portfolio/components/PortfolioView"

export const metadata: Metadata = { title: PAGE_TITLES.portfolio }

/** Minha carteira: redireciona para a primeira aba (ou a do endereço antigo `?aba=`, ZC-27). */
export default function CarteiraPage() {
    return <PortfolioView />
}
