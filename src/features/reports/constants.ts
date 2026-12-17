import type { PermissionKey } from "@/lib/permissions/catalog"

/**
 * Relatórios em PDF (ZC-30) e planilhas (ZC-89) do Agente Assistente e do MCP: catálogo de tipos prontos, que leem os mesmos serviços
 * dos dashboards, e o tipo `personalizado`, montado pelo agente com dados que ele já consultou.
 */

export const REPORT_TYPES = [
    "meu_dia",
    "meus_resultados",
    "time",
    "resultados",
    "base",
    "campanhas",
    "relatorio_campanha",
    "agente_vendedor",
    "classificador_oportunidades",
    "classificador_resultados",
    "personalizado",
] as const
export type ReportType = (typeof REPORT_TYPES)[number]

/** Título padrão de cada tipo (a pessoa pode pedir outro). */
export const REPORT_TITLE: Record<ReportType, string> = {
    meu_dia: "Meu dia",
    meus_resultados: "Meus resultados",
    time: "Desempenho do time",
    resultados: "Resultados da empresa",
    base: "Base de clientes",
    campanhas: "Desempenho das campanhas",
    relatorio_campanha: "Relatório da campanha",
    agente_vendedor: "Agente Vendedor",
    classificador_oportunidades: "Oportunidades de recompra",
    classificador_resultados: "Resultado das indicações do Classificador",
    personalizado: "Relatório",
}

/**
 * Permissão exigida por tipo — a mesma da aba ou tela de onde os dados vêm (403 sem ela). `null` = só o acesso à
 * empresa: no `personalizado` os dados já passaram pelas permissões das ferramentas que o agente usou.
 */
export const REPORT_PERMISSION: Record<ReportType, PermissionKey | null> = {
    meu_dia: "dashboard.view",
    meus_resultados: "dashboard.view",
    time: "dashboard.team",
    resultados: "dashboard.results",
    base: "dashboard.base",
    campanhas: "dashboard.campaigns",
    relatorio_campanha: "dashboard.campaign_report",
    agente_vendedor: "sales_agent.view",
    classificador_oportunidades: "classificador.opportunities",
    classificador_resultados: "classificador.results",
    personalizado: null,
}

/** Formatos de valor das células e indicadores. */
export const REPORT_FORMATS = ["texto", "numero", "moeda", "percentual", "data", "quantidade", "minutos"] as const
export type ReportFormat = (typeof REPORT_FORMATS)[number]

/** Formatos que podem ser totalizados (soma). */
export const SUMMABLE_FORMATS: ReadonlySet<ReportFormat> = new Set(["numero", "moeda", "quantidade"])

/** Limites do `personalizado` e das listas longas (o PDF roda dentro da requisição). */
export const REPORT_LIMITS = {
    secoes: 12,
    colunas: 12,
    linhasPorTabela: 500,
    indicadores: 24,
    texto: 4000,
    /** Tipos paginados (oportunidades do Classificador): linhas lidas no máximo. */
    linhasPaginadas: 2000,
    titulo: 120,
    pedido: 500,
} as const

/**
 * Planilhas do assistente e do MCP (ZC-89). Decisões do plano aprovado (v1, 17/12/2026, D1–D5 pelas recomendações):
 * CSV com `;` e decimal `,` (Excel pt-BR), uma tabela por CSV, até 5.000 linhas por tabela, 40 colunas e 100 mil
 * células; filtro `colunas` nos tipos prontos; download comum em `/reports/{id}/download`.
 */
export const SPREADSHEET_FORMATS = ["xlsx", "csv"] as const
export type SpreadsheetFormat = (typeof SPREADSHEET_FORMATS)[number]
export const REPORT_FILE_FORMATS = ["pdf", ...SPREADSHEET_FORMATS] as const
export type ReportFileFormat = (typeof REPORT_FILE_FORMATS)[number]

export const REPORT_CONTENT_TYPES: Record<ReportFileFormat, string> = {
    pdf: "application/pdf",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    csv: "text/csv; charset=utf-8",
}

export const PLANILHA_LIMITS = {
    secoes: 12,
    colunas: 40,
    linhasPorTabela: 5000,
    celulas: 100_000,
    indicadores: 100,
    celulaTexto: 1000,
    texto: 4000,
} as const

/** Entidade de auditoria e origem do registro. */
export const REPORT_AUDIT_ENTITY = "RelatorioPdf"
export const REPORT_SPREADSHEET_AUDIT_ENTITY = "RelatorioPlanilha"
export const REPORT_ORIGINS = ["assistente", "mcp", "interface"] as const
export type ReportOrigin = (typeof REPORT_ORIGINS)[number]

/** Validade da URL assinada devolvida (segundos). */
export const REPORT_URL_EXPIRES_IN = 600

/** Avisos de identidade visual (vão para a resposta, que o agente repassa à pessoa). */
export const REPORT_WARNINGS = {
    semLogo: "A empresa não tem logo cadastrado; usei o nome da empresa no lugar.",
    logoIlegivel: "Não consegui ler o logo da empresa; usei o nome da empresa no lugar.",
    capaIlegivel: "Não consegui ler a capa da empresa; o relatório saiu sem ela.",
    zaturnoIlegivel: "Não consegui ler o logo do Zaturno; o relatório saiu com o nome no lugar.",
} as const
