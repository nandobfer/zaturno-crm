import type { FieldErrors, FieldPath, UseFormReturn } from "react-hook-form"
import { LANDING_AGENT_IDS, LANDING_AGENT_LABELS, type LandingAgentId } from "@/features/landing/agents"
import type { LandingPublishInput } from "@/features/landing/schemas"

/** Formulário do rascunho da próxima versão da página de apresentação (ZC-14). */
export type LandingForm = LandingPublishInput
export type LandingFormApi = UseFormReturn<LandingForm>

export const LANDING_TABS = [
    { value: "secoes", label: "Seções" },
    // Destaque animado do botão "Agentes" do topo (ZC-61).
    { value: "destaque", label: "Destaque do topo" },
    { value: "inicio", label: "Início" },
    { value: "recursos", label: "Recursos" },
    { value: "passos", label: "Como funciona" },
    { value: "planos", label: "Planos" },
    { value: "convite", label: "Convite final" },
    // Páginas dos agentes (ZC-58), uma aba por agente.
    { value: "agente-atendente", label: LANDING_AGENT_LABELS.atendente },
    { value: "agente-classificador", label: LANDING_AGENT_LABELS.classificador },
    { value: "agente-assistente", label: LANDING_AGENT_LABELS.assistente },
    { value: "agente-garimpeiro", label: LANDING_AGENT_LABELS.garimpeiro },
    { value: "rodape", label: "Rodapé" },
    { value: "botoes", label: "Botões" },
    { value: "seo", label: "Buscadores" },
] as const

export type LandingTab = (typeof LANDING_TABS)[number]["value"]
export type LandingAgentTab = `agente-${LandingAgentId}`

export const agentTabOf = (agent: LandingAgentId): LandingAgentTab => `agente-${agent}`

/** Agente de uma aba de página de agente (ou `null` nas demais). */
export const agentOfTab = (tab: LandingTab): LandingAgentId | null => LANDING_AGENT_IDS.find((agent) => agentTabOf(agent) === tab) ?? null

const TAB_OF_FIELD: Record<string, LandingTab> = {
    secoes: "secoes",
    particulas: "secoes",
    destaqueAgentes: "destaque",
    inicio: "inicio",
    recursos: "recursos",
    passos: "passos",
    planos: "planos",
    convite: "convite",
    rodape: "rodape",
    botoes: "botoes",
    seo: "seo",
}

/**
 * Abas com erro, na ordem das abas. O bloco `agentes` abre a aba do agente com erro; o nome do menu "Agentes" fica na
 * aba Seções.
 */
export function landingErrorTabs(errors: FieldErrors<LandingForm>): LandingTab[] {
    const conteudo = (errors.conteudo ?? {}) as Record<string, unknown>
    const tabs = new Set<LandingTab>(
        Object.keys(conteudo)
            .map((key) => TAB_OF_FIELD[key])
            .filter((tab): tab is LandingTab => Boolean(tab)),
    )
    const agentes = (conteudo.agentes ?? {}) as Record<string, unknown>
    for (const key of Object.keys(agentes)) {
        if (key === "menu") tabs.add("secoes")
        else if ((LANDING_AGENT_IDS as readonly string[]).includes(key)) tabs.add(agentTabOf(key as LandingAgentId))
    }
    return LANDING_TABS.map((tab) => tab.value).filter((tab) => tabs.has(tab))
}

/** Listas que os campos genéricos editam, na landing e nas páginas dos agentes (ZC-58). */
export type LandingHighlightsPath = "conteudo.inicio.destaques" | `conteudo.agentes.${LandingAgentId}.inicio.destaques`
export type LandingStepsPath = "conteudo.passos.itens" | `conteudo.agentes.${LandingAgentId}.passos.itens`
export type LandingFeaturesPath = "conteudo.recursos.itens" | `conteudo.agentes.${LandingAgentId}.recursos.itens`

/** Caminho de um campo de um item de lista (`<lista>.<índice>.<campo>`). */
export const landingPath = (list: string, index: number, field: string) => `${list}.${index}.${field}` as FieldPath<LandingForm>

/** Id de um item novo (o `crypto.randomUUID` não existe fora de HTTPS, como na prévia por IP). */
export const newLandingItemId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

/** Caminho da integração Landing Page, onde ficam as partes da página (ZC-27). */
export const LANDING_PATH = "/administracao/integracoes/landing"
