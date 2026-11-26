import type { Metadata } from "next"
import { agentPagePath, type LandingAgentId } from "../agents"
import { getPublicLandingContent } from "./landing-service"
import { publicSiteOrigin } from "./site-origin"

export const LANDING_SITE_NAME = "Zaturno CRM"

/**
 * Metadados de uma página pública de marketing (ZC-58): título e descrição publicados, canônico, Open Graph e cartão
 * de compartilhamento, indexável. `path` é o caminho da página (`/` ou `/agente-…`).
 */
export async function publicPageMetadata({ title, description, path }: { title: string; description: string; path: string }): Promise<Metadata> {
    const origin = await publicSiteOrigin()
    return {
        metadataBase: new URL(origin),
        title: { absolute: title },
        description,
        alternates: { canonical: path },
        openGraph: { title, description, url: path, siteName: LANDING_SITE_NAME, locale: "pt_BR", type: "website" },
        twitter: { card: "summary", title, description },
        robots: { index: true, follow: true },
    }
}

/** Metadados da página de um agente, pelos textos de buscadores publicados na integração "Landing Page". */
export async function agentPageMetadata(agent: LandingAgentId): Promise<Metadata> {
    const { agentes } = await getPublicLandingContent()
    const { seo } = agentes[agent]
    return publicPageMetadata({ title: seo.titulo, description: seo.descricao, path: agentPagePath(agent) })
}
