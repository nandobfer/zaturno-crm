import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { IndicationResultsView } from "@/features/classificador/components/results/IndicationResultsView"

export const metadata: Metadata = { title: PAGE_TITLES.indicationResults }

export default function ResultadoIndicacoesPage() {
    return <IndicationResultsView />
}
