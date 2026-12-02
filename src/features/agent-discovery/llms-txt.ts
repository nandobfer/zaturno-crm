import { LANDING_AGENT_IDS, agentPagePath } from "@/features/landing/agents"
import type { LandingContent } from "@/features/landing/schemas"
import { DATA_DELETION_PATH, PRIVACY_PATH, TERMS_PATH } from "@/features/legal/constants"
import { API_DOCS_PATH, ARD_PATH, OPENAPI_PATH } from "./ard-manifest"

/**
 * `/llms.txt` (ZC-73): Markdown com H1 e links absolutos para as páginas públicas e os recursos para desenvolvedores e
 * agentes. As descrições vêm dos textos de buscadores publicados na integração "Landing Page". Módulo PURO.
 */
export function buildLlmsTxt({ origin, content }: { origin: string; content: Pick<LandingContent, "seo" | "agentes"> }): string {
    const url = (path: string) => new URL(path, origin).href
    const line = (label: string, path: string, description?: string) => `- [${label}](${url(path)})${description ? `: ${oneLine(description)}` : ""}`

    return [
        "# Zaturno CRM",
        "",
        `> ${oneLine(content.seo.descricao)}`,
        "",
        "O Zaturno CRM é um CRM com agentes de IA para atendimento, classificação de oportunidades e prospecção pelo WhatsApp. Cada empresa tem o seu CRM, com identidade visual própria.",
        "",
        "## Páginas públicas",
        line("Início", "/", content.seo.descricao),
        ...LANDING_AGENT_IDS.map((id) => line(content.agentes[id].rotuloMenu, agentPagePath(id), content.agentes[id].seo.descricao)),
        line("Termos de uso", TERMS_PATH),
        line("Política de privacidade", PRIVACY_PATH),
        line("Exclusão de conta e de dados", DATA_DELETION_PATH),
        "",
        "## Para desenvolvedores e agentes",
        line("Especificação OpenAPI", OPENAPI_PATH, "API pública por token (entrada de dados, webhook do WhatsApp e servidor MCP)"),
        line("Documentação da API", API_DOCS_PATH),
        line("Manifesto ARD", ARD_PATH),
        "",
        "## Acesso",
        "O CRM de cada empresa fica atrás de login (`/sign-in`) e não deve ser rastreado.",
        "",
    ].join("\n")
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim()
