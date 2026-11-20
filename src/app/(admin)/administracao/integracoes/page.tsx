import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { IntegrationList } from "@/features/integrations/components/IntegrationList"

export const metadata: Metadata = { title: PAGE_TITLES.integrations }

export default function IntegracoesPage() {
    return <IntegrationList />
}
