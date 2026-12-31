/**
 * Segmentos estáticos de primeiro nível de `src/app` e `src/app/api` — nenhuma empresa pode
 * usar estes identificadores, para a rota `/[slug]` nunca colidir com uma página do sistema.
 * O teste `__tests__/lib/companies/reserved-slugs.test.ts` falha se faltar algum.
 */
export const RESERVED_SLUGS = [
    "api",
    "cadastros",
    "administracao",
    "audit-logs",
    "auditoria",
    "profile",
    "perfil",
    "sign-in",
    "sign-up",
    "docs",
    "_next",
    "static",
    "public",
    "favicon.ico",
    "robots.txt",
    "sitemap.xml",
    "admin",
    "empresas",
    "sem-acesso",
    "not-found",
    "webhooks",
    "mcp",
    // Chat do Agente Assistente (`/api/assistant/**`, ZC-20).
    "assistant",
    "routines",
    "openapi.json",
    "pusher",
    "users",
    "companies",
    "roles",
    "integrations",
    // Namespace das rotas globais do Aprender (`/api/learning/**`).
    "learning",
    // Área dos alunos do Aprender (`/aprender/**`).
    "aprender",
    "health",
    "cep",
    "entrada",
    "view-as",
    "ai",
    // Cota das assinaturas de IA nas abas Consumo de "Provedores de IA" (`/api/opencode/**`, `/api/command-code/**`; ZC-75).
    "opencode",
    "command-code",
    "storage",
    "access",
    // Rotas do Auth.js e o autocadastro (`/api/auth/**`).
    "auth",
    // Integração Engramind (`/api/engramind/**`: estado, configuração automática, pendências e webhook).
    "engramind",
    // "Esqueci minha senha" (`/forgot-password`) e a página do link do e-mail (`/reset-password`, ZC-78).
    "forgot-password",
    "reset-password",
    // Página do link do convite por e-mail (ZC-82).
    "accept-invite",
    // Arquivos de marca do Tema da plataforma (`/api/platform-theme/**`).
    "platform-theme",
    // Início do app de quem entrou (`/inicio`; a raiz é a página pública de apresentação, ZC-9).
    "inicio",
    // Termos de uso e política de privacidade públicos (`/termos`, `/privacidade`, ZC-9).
    "termos",
    "privacidade",
    // Instruções públicas de exclusão de conta e de dados (`/exclusao-de-dados`, ZC-80).
    "exclusao-de-dados",
    // Assinatura de um plano depois de entrar ou se cadastrar (`/assinar?plano=&ciclo=`, ZC-23).
    "assinar",
    // Guias de primeiros passos na tela de quem está logado (`/api/guides/**`, ZC-24).
    "guides",
    // App instalável (ZC-49): service worker e página offline (`/sw.js`, `/offline.html`). Com o ponto, nunca são slug
    // válido; ficam aqui porque a guarda exige todo segmento estático de `src/app`.
    "sw.js",
    "offline.html",
    // Páginas públicas dos agentes (`/agente-atendente` etc., ZC-58).
    "agente-atendente",
    "agente-classificador",
    "agente-assistente",
    "agente-garimpeiro",
    // Descoberta por agentes de IA (`/llms.txt`, `/.well-known/ard.json`, ZC-73). Com o ponto, nunca são slug válido.
    "llms.txt",
    // Script de captura dos sites das empresas (`/marketing/v1.js`, ZC-94).
    "marketing",
    ".well-known",
] as const

const RESERVED = new Set<string>(RESERVED_SLUGS)

export function isReservedSlug(slug: string): boolean {
    return RESERVED.has(slug.trim().toLowerCase())
}
