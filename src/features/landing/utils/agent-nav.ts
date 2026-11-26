import { LANDING_AGENT_IDS, agentPagePath, type LandingAgentId } from "../agents"
import type { AgentPageContent, AgentPagesContent } from "../agent-schemas"
import type { LandingNavItem } from "./landing-sections"

/** Item do menu "Agentes" (topo e rodapé de todas as páginas públicas). */
export interface LandingAgentLink {
    id: LandingAgentId
    label: string
    href: string
    current: boolean
}

export interface LandingAgentsNav {
    label: string
    links: LandingAgentLink[]
}

/** Menu "Agentes": as 4 páginas na ordem fixa, com o nome publicado e a página aberta marcada. */
export function landingAgentsNav(agentes: AgentPagesContent, current: LandingAgentId | null = null): LandingAgentsNav {
    return {
        label: agentes.menu.rotulo,
        links: LANDING_AGENT_IDS.map((id) => ({ id, label: agentes[id].rotuloMenu, href: agentPagePath(id), current: id === current })),
    }
}

/** Âncoras do topo numa página de agente: Demonstração, Como funciona e Recursos, com os nomes publicados. */
export function agentPageNavItems(page: AgentPageContent): LandingNavItem[] {
    return [
        { id: "demonstracao", label: page.demonstracao.rotuloMenu, href: "#demonstracao" },
        { id: "como-funciona", label: page.passos.rotuloMenu, href: "#como-funciona" },
        { id: "recursos", label: page.recursos.rotuloMenu, href: "#recursos" },
    ]
}
