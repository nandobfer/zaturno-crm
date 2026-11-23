import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getIntegrationDef, isIntegrationId } from "@/lib/integrations/catalog"
import { IntegrationDetailPage } from "@/features/integrations/components/IntegrationDetailPage"

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const { id } = await params
    return { title: getIntegrationDef(id)?.name ?? "Integração" }
}

/** Uma aba de uma integração (`/administracao/integracoes/ai/resumo`, ZC-27); aba inexistente cai na primeira. */
export default async function IntegracaoAbaPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!isIntegrationId(id)) notFound()
    return <IntegrationDetailPage id={id} />
}
