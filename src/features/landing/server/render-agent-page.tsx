import { getAuthEntry } from "@/lib/auth/server"
import { isSignupAvailable } from "@/features/auth/services/signup-settings"
import { agentPagePath, type LandingAgentId } from "../agents"
import { AgentJsonLd, agentJsonLd } from "../components/agents/AgentJsonLd"
import { AgentPage } from "../components/agents/AgentPage"
import { LANDING_SITE_NAME } from "../services/landing-metadata"
import { getPublicLandingContent } from "../services/landing-service"
import { publicSiteOrigin } from "../services/site-origin"

/**
 * Página pública de um agente (ZC-58), no servidor: lê só o que decide os botões (há sessão? o cadastro está aberto?)
 * e o conteúdo vigente da integração "Landing Page" (nunca lança), e entrega tudo pronto à tela, com o JSON-LD.
 */
export async function renderAgentPage(agent: LandingAgentId) {
    const [entry, signupOpen, content, origin] = await Promise.all([getAuthEntry(), isSignupAvailable(), getPublicLandingContent(), publicSiteOrigin()])
    const page = content.agentes[agent]
    return (
        <>
            <AgentJsonLd data={agentJsonLd({ origin, path: agentPagePath(agent), name: page.rotuloMenu, description: page.seo.descricao, homeName: LANDING_SITE_NAME })} />
            <AgentPage agent={agent} signedIn={entry.status !== "signed-out"} signupOpen={signupOpen} content={content} />
        </>
    )
}
