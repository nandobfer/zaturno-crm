import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getIntegrationDef, isIntegrationId } from "@/lib/integrations/catalog"
import { IntegrationDetailPage } from "@/features/integrations/components/IntegrationDetailPage"

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const { id } = await params
    return { title: getIntegrationDef(id)?.name ?? "Integração" }
}

/**
 * Seção de uma aba de integração (`/administracao/integracoes/ai/assistente/memorias`, ZC-27): as seções do Agente
 * Assistente e os subagentes do Agente Classificador. Seção desconhecida cai na primeira da aba.
 */
export default async function IntegracaoSecaoPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!isIntegrationId(id)) notFound()
    return <IntegrationDetailPage id={id} />
}
