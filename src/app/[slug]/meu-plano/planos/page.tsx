import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { PlanCatalogView } from "@/features/company-plan/components/PlanCatalogView"
import { getPublicLandingContent } from "@/features/landing/services/landing-service"

export const metadata: Metadata = { title: PAGE_TITLES.planCatalog }
export const dynamic = "force-dynamic"

/** Planos do app (ZC-12): o mesmo card da página inicial, com o selo do destaque publicado nela (nunca lança). */
export default async function MeuPlanoPlanosPage() {
    const content = await getPublicLandingContent()
    return <PlanCatalogView featuredLabel={content.planos.rotuloDestaque} />
}
