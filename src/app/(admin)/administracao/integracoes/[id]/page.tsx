import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getIntegrationDef, isIntegrationId } from "@/lib/integrations/catalog"
import { IntegrationDetailPage } from "@/features/integrations/components/IntegrationDetailPage"

/** Aba com o nome da integração, que vem do catálogo (não precisa carregar nada). */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const { id } = await params
    return { title: getIntegrationDef(id)?.name ?? "Integração" }
}

export default async function IntegracaoPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!isIntegrationId(id)) notFound()
    return <IntegrationDetailPage id={id} />
}
