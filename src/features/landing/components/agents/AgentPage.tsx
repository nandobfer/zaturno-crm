"use client"

import type { LandingAgentId } from "../../agents"
import type { AgentPageContent, AgentPagesContent } from "../../agent-schemas"
import type { LandingContent } from "../../schemas"
import { landingCtas } from "../../utils/landing-cta"
import { agentPageNavItems, landingAgentsNav } from "../../utils/agent-nav"
import { LandingFeatures } from "../LandingFeatures"
import { LandingFinalCta } from "../LandingFinalCta"
import { LandingSection } from "../LandingSection"
import { LandingShell } from "../LandingShell"
import { LandingSteps } from "../LandingSteps"
import { AgentHero } from "./AgentHero"
import { AssistantDemo } from "./demos/AssistantDemo"
import { AttendantDemo } from "./demos/AttendantDemo"
import { ClassifierDemo } from "./demos/ClassifierDemo"
import { ProspectorDemo } from "./demos/ProspectorDemo"

export interface AgentPageProps {
    agent: LandingAgentId
    /** Há sessão (com ou sem perfil ativo). Decidido no servidor, como na landing. */
    signedIn: boolean
    /** Cadastro aberto: "Testar agora" vai ao cadastro; senão, à entrada. */
    signupOpen: boolean
    /** Conteúdo vigente da integração "Landing Page" (ou o de fábrica), lido no servidor. */
    content: LandingContent
}

/** Passos com 4 itens ficam em 4 colunas no desktop; com outra quantidade, em até 3. */
const stepsGrid = (count: number) => (count === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-3")

function Demo({ agent, agentes }: { agent: LandingAgentId; agentes: AgentPagesContent }) {
    switch (agent) {
        case "atendente":
            return <AttendantDemo caption={agentes.atendente.demonstracao.descricao} script={agentes.atendente.demonstracao.roteiro} />
        case "classificador":
            return <ClassifierDemo caption={agentes.classificador.demonstracao.descricao} script={agentes.classificador.demonstracao.roteiro} />
        case "assistente":
            return <AssistantDemo caption={agentes.assistente.demonstracao.descricao} script={agentes.assistente.demonstracao.roteiro} />
        case "garimpeiro":
            return <ProspectorDemo caption={agentes.garimpeiro.demonstracao.descricao} script={agentes.garimpeiro.demonstracao.roteiro} />
    }
}

/**
 * Página pública de um agente (ZC-58), na mesma casca da landing: início, demonstração animada, como funciona, recursos
 * (personalização e capacidades) e o convite final reaproveitado. Os botões dependem só da sessão, lida no servidor.
 */
export function AgentPage({ agent, signedIn, signupOpen, content }: AgentPageProps) {
    const page: AgentPageContent = content.agentes[agent]
    const ctas = landingCtas({ signedIn, signupOpen, labels: content.botoes })
    return (
        <LandingShell signedIn={signedIn} ctas={ctas} nav={agentPageNavItems(page)} agents={landingAgentsNav(content.agentes, agent)} content={content} testId={`agent-page-${agent}`}>
            <AgentHero agent={agent} ctas={ctas} content={page.inicio} />
            <LandingSection id="demonstracao" eyebrow={page.demonstracao.chamada} title={page.demonstracao.titulo}>
                <Demo agent={agent} agentes={content.agentes} />
            </LandingSection>
            <LandingSteps content={page.passos} gridClassName={stepsGrid(page.passos.itens.length)} />
            <LandingFeatures content={page.recursos} />
            <LandingFinalCta ctas={ctas} content={page.convite} />
        </LandingShell>
    )
}
