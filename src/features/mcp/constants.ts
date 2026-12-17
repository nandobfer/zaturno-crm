/**
 * Constantes do MCP do Zaturno (ZC-19). Módulo puro: usado pelo servidor, pelas ferramentas e pela tela de
 * "Meu perfil" (rótulos dos domínios e das expirações).
 */

/** Prefixo do valor do token pessoal (`ztn_…`). */
export const PERSONAL_TOKEN_PREFIX = "ztn_"
/** Caracteres do valor mostrados na tela para reconhecer o token. */
export const PERSONAL_TOKEN_VISIBLE_LENGTH = 12
/** Tokens ativos (não revogados nem expirados) por pessoa. */
export const PERSONAL_TOKEN_MAX_ACTIVE = 10
/** "Último uso" é gravado no máximo a cada 5 minutos. */
export const PERSONAL_TOKEN_LAST_USE_THROTTLE_MS = 5 * 60_000
/** Chamadas de ferramenta por minuto por token. */
export const MCP_RATE_LIMIT_PER_MINUTE = 120
/** Tamanho máximo do texto devolvido por uma ferramenta (o resto é cortado com aviso para paginar). */
export const MCP_MAX_RESULT_CHARS = 60_000

export const PERSONAL_TOKEN_ACCESS = ["escrita", "leitura"] as const
export type PersonalTokenAccess = (typeof PERSONAL_TOKEN_ACCESS)[number]
export const PERSONAL_TOKEN_ACCESS_LABELS: Record<PersonalTokenAccess, string> = {
    escrita: "Leitura e escrita",
    leitura: "Somente leitura",
}

export const PERSONAL_TOKEN_EXPIRATIONS = ["30", "90", "365", "nunca"] as const
export type PersonalTokenExpiration = (typeof PERSONAL_TOKEN_EXPIRATIONS)[number]
export const PERSONAL_TOKEN_DEFAULT_EXPIRATION: PersonalTokenExpiration = "90"
export const PERSONAL_TOKEN_EXPIRATION_LABELS: Record<PersonalTokenExpiration, string> = {
    "30": "30 dias",
    "90": "90 dias",
    "365": "1 ano",
    nunca: "Sem expiração",
}

/**
 * Domínios das ferramentas (escopo opcional do token). `geral` não entra na escolha: está sempre liberado e só tem
 * ferramentas sem dado de negócio (a própria conta, as empresas que a pessoa acessa e a documentação do app).
 */
export const MCP_DOMAINS = [
    "equipe",
    "dashboard",
    "meu_dia",
    "alertas",
    "funil",
    "clientes",
    "carteiras",
    "agenda",
    "visitas",
    "cotacoes",
    "propostas",
    "atendimento",
    "classificador",
    "garimpeiro",
    "campanhas",
    "produtos",
    "estoque",
    "ofertas",
    "configuracoes",
    "empresas",
    "usuarios",
    "perfis",
    "auditoria",
    "guias",
    "landing",
    "relatorios",
] as const
export type McpDomain = (typeof MCP_DOMAINS)[number]
export type McpToolDomain = McpDomain | "geral"

export const MCP_DOMAIN_LABELS: Record<McpDomain, string> = {
    equipe: "Membros e filiais da empresa",
    dashboard: "Dashboard",
    meu_dia: "Meu dia",
    alertas: "Alertas",
    funil: "Funil",
    clientes: "Clientes",
    carteiras: "Carteiras",
    agenda: "Tarefas e Agenda",
    visitas: "Visitas",
    cotacoes: "Cotações",
    propostas: "Propostas",
    atendimento: "Atendimento",
    classificador: "Agente Classificador",
    garimpeiro: "Agente Garimpeiro",
    campanhas: "Campanhas",
    produtos: "Produtos",
    estoque: "Estoque",
    ofertas: "Ofertas",
    configuracoes: "Configurações",
    empresas: "Empresas e filiais",
    usuarios: "Usuários",
    perfis: "Perfis",
    auditoria: "Auditoria",
    guias: "Guias de primeiros passos",
    landing: "Página de apresentação",
    relatorios: "Relatórios e planilhas",
}

/** Caminho do endpoint MCP (relativo à origem do app). */
export const MCP_ENDPOINT_PATH = "/api/mcp"
