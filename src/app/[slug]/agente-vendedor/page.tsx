import { notFound, redirect } from "next/navigation"
import { getCompanyContext } from "@/lib/auth/server"
import { legacyAgentUrl } from "@/features/dashboard/utils/legacy-agent-url"

/**
 * Endereço antigo da atuação do agente: a tela virou a aba "Agente Vendedor" do dashboard. Quem
 * abre por favorito ou link de aviso vai para o dashboard já nessa aba, com os filtros.
 */
export default async function AgenteVendedorPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const { slug } = await params
    const ctx = await getCompanyContext(slug)
    if (!ctx) notFound()
    redirect(legacyAgentUrl(slug, await searchParams))
}
