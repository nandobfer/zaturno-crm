import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { integrationsRegistry } from "@/features/integrations/registry/definitions"
import { legacyProvidersRedirect } from "@/features/integrations/legacy-paths"
import { IntegrationsCentralPage } from "@/features/integrations/components/IntegrationsCentralPage"

export async function generateMetadata({ params }: { params: Promise<{ slug?: string[] }> }): Promise<Metadata> {
    const { slug = [] } = await params
    const match = integrationsRegistry.match(slug)
    return { title: match?.kind === "integration" ? (integrationsRegistry.get(match.id)?.name ?? PAGE_TITLES.integrations) : PAGE_TITLES.integrations }
}

/**
 * Central de integrações inteira (`/administracao/integracoes`, `/administracao/integracoes/<id>/<aba>/<secao>`): o
 * registro resolve a página e os caminhos antigos (ZC-75: `ai` → `ia`, `ai/provedores` → `provedores-ia`, `ai_gemini` →
 * `provedores-ia/gemini`). A aba e a seção ficam no caminho (ZC-27) e a
 * permissão é conferida pela API da central (sem ver a integração, a página genérica de não encontrado).
 */
export default async function IntegracoesPage({ params, searchParams }: { params: Promise<{ slug?: string[] }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
    const { slug = [] } = await params
    const legacy = legacyProvidersRedirect(slug, (await searchParams) ?? {})
    if (legacy) redirect(legacy)
    const match = integrationsRegistry.match(slug)
    if (match?.kind === "redirect") redirect(match.to)
    if (!match) notFound()
    return <IntegrationsCentralPage slug={slug} />
}
