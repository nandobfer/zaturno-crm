import type { Metadata } from "next"
import { agentPageMetadata } from "@/features/landing/services/landing-metadata"
import { renderAgentPage } from "@/features/landing/server/render-agent-page"

export const dynamic = "force-dynamic"

/** Título, descrição, canônico e Open Graph vêm da página do Agente Atendente na integração "Landing Page" (ZC-58). */
export function generateMetadata(): Promise<Metadata> {
    return agentPageMetadata("atendente")
}

/** Página pública do Agente Atendente (ZC-58). */
export default function AgenteAtendentePage() {
    return renderAgentPage("atendente")
}
