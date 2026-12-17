import { z } from "zod"
import { campaignReportQuerySchema, dashboardQuerySchema, salesAgentDashboardQuerySchema } from "@/features/dashboard/schemas"
import { opportunitiesQuerySchema, resultsQuerySchema } from "@/features/classificador/schemas"
import { PLANILHA_LIMITS, REPORT_FORMATS, REPORT_LIMITS, REPORT_TYPES, SPREADSHEET_FORMATS, SUMMABLE_FORMATS } from "./constants"

/**
 * Pedido de relatório em PDF (ZC-30). Cada tipo pronto reaproveita o schema da rota de onde os dados vêm (mesmos
 * padrões, mesmos números); o `personalizado` recebe as seções montadas pelo agente, validadas aqui.
 */

const common = {
    titulo: z.string().trim().min(3, "Título curto demais").max(REPORT_LIMITS.titulo, `Título com até ${REPORT_LIMITS.titulo} caracteres`).optional(),
    /** O pedido da pessoa, como ela escreveu: só vai para o cabeçalho do PDF. */
    pedido: z.string().trim().max(REPORT_LIMITS.pedido, `Pedido com até ${REPORT_LIMITS.pedido} caracteres`).optional(),
}

const label = (max: number) => z.string().trim().min(1, "Informe o texto").max(max, `Use até ${max} caracteres`)
const format = z.enum(REPORT_FORMATS, { error: "Formato inválido" })
const count = (value: number) => value.toLocaleString("pt-BR")

interface SectionLimits {
    colunas: number
    linhasPorTabela: number
    indicadores: number
    texto: number
    celulaTexto: number
}

const NUMERIC_FORMATS: ReadonlySet<string> = new Set(["numero", "moeda", "percentual", "quantidade", "minutos"])
const MAX_CELL_ISSUES = 5

/**
 * Valor compatível com o formato (planilha, ZC-89): formatos numéricos só aceitam número (texto como "1500,50" viraria
 * célula de texto e ficaria fora do total) e `data` só aceita `AAAA-MM-DD` (com hora opcional) ou número. Devolve o
 * motivo da recusa, ou `null`.
 */
export function cellFormatProblem(value: string | number | null, formato: string): string | null {
    if (value === null) return null
    if (NUMERIC_FORMATS.has(formato) && typeof value !== "number") return `use número (sem "R$", "%" nem separador de milhar; decimal com ponto) para o formato ${formato}`
    if (formato === "data" && typeof value === "string" && (!/^\d{4}-\d{2}-\d{2}(T|$)/.test(value) || Number.isNaN(new Date(value).getTime()))) return "use a data no formato AAAA-MM-DD"
    return null
}

/**
 * Seções do `personalizado` com os limites de cada formato (PDF: ZC-30; planilha: ZC-89, maiores). `strict`: só na
 * planilha, o valor de cada célula e indicador precisa combinar com o formato (o contrato do PDF não muda).
 */
function customSectionWith(limits: SectionLimits, strict = false) {
    const cell = z.union([z.string().max(limits.celulaTexto, `Célula com até ${count(limits.celulaTexto)} caracteres`), z.number().finite(), z.null()])
    const indicatorsSection = z
        .object({
            tipo: z.literal("indicadores"),
            titulo: label(80),
            itens: z
                .array(z.object({ rotulo: label(60), valor: z.union([z.number().finite(), z.string().max(60), z.null()]), formato: format }))
                .min(1, "Informe ao menos um indicador")
                .max(limits.indicadores, `Até ${limits.indicadores} indicadores por seção`),
        })
        .superRefine((value, ctx) => {
            if (!strict) return
            value.itens.forEach((item, index) => {
                const problem = cellFormatProblem(item.valor, item.formato)
                if (problem) ctx.addIssue({ code: "custom", path: ["itens", index, "valor"], message: `Indicadores "${value.titulo}", "${item.rotulo}": ${problem}.` })
            })
        })
    const tableSection = z
        .object({
            tipo: z.literal("tabela"),
            titulo: label(80),
            colunas: z
                .array(z.object({ rotulo: label(40), formato: format, totalizar: z.boolean().optional() }))
                .min(1, "Informe ao menos uma coluna")
                .max(limits.colunas, `Até ${limits.colunas} colunas por tabela`),
            linhas: z.array(z.array(cell)).max(limits.linhasPorTabela, `Até ${count(limits.linhasPorTabela)} linhas por tabela; divida o pedido em mais de um arquivo`),
        })
        .superRefine((value, ctx) => {
            value.linhas.forEach((row, index) => {
                if (row.length !== value.colunas.length) ctx.addIssue({ code: "custom", path: ["linhas", index], message: `A linha ${index + 1} tem ${row.length} células; a tabela tem ${value.colunas.length} colunas.` })
            })
            value.colunas.forEach((column, index) => {
                if (column.totalizar && !SUMMABLE_FORMATS.has(column.formato)) ctx.addIssue({ code: "custom", path: ["colunas", index, "totalizar"], message: "Só colunas de número, moeda ou quantidade podem ser totalizadas." })
            })
            if (!strict) return
            let issues = 0
            for (let r = 0; r < value.linhas.length && issues < MAX_CELL_ISSUES; r++) {
                value.colunas.forEach((column, c) => {
                    const problem = issues < MAX_CELL_ISSUES ? cellFormatProblem(value.linhas[r]![c] ?? null, column.formato) : null
                    if (!problem) return
                    issues++
                    ctx.addIssue({ code: "custom", path: ["linhas", r, c], message: `Tabela "${value.titulo}", linha ${r + 1}, coluna "${column.rotulo}": ${problem}.` })
                })
            }
        })
    const textSection = z.object({ tipo: z.literal("texto"), titulo: label(80).optional(), texto: label(limits.texto) })
    return z.discriminatedUnion("tipo", [indicatorsSection, tableSection, textSection])
}

export const customSectionSchema = customSectionWith({ ...REPORT_LIMITS, celulaTexto: 300 })
export type CustomSection = z.infer<typeof customSectionSchema>

/** Seções do `personalizado` da planilha (ZC-89): até 5.000 linhas e 40 colunas por tabela. */
export const spreadsheetSectionSchema = customSectionWith(PLANILHA_LIMITS, true)

const opportunitiesFilters = opportunitiesQuerySchema.omit({ offset: true, limit: true })

const personalizadoTitle = z.string().trim().min(3, "Informe o título do relatório").max(REPORT_LIMITS.titulo, `Título com até ${REPORT_LIMITS.titulo} caracteres`)
/** Texto livre do período que os dados cobrem ("Outubro de 2026"). */
const periodoDescricao = z.string().trim().max(80, "Período com até 80 caracteres").optional()

/**
 * Dia `AAAA-MM-DD` do período personalizado do dashboard vira meio-dia de Brasília antes do `coerce.date`, como a tela
 * envia (`useDashboardFilters`): sem isso, "2026-10-01" seria meia-noite UTC, que ainda é 30/09 em Brasília, e o
 * relatório começaria um dia antes da tela (ZC-89).
 */
const dashboardDay = z.preprocess((value) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00.000-03:00` : value), z.coerce.date().optional())
const dashboardShape = { ...dashboardQuerySchema.shape, de: dashboardDay, ate: dashboardDay }
const salesAgentShape = { ...salesAgentDashboardQuerySchema.shape, de: dashboardDay, ate: dashboardDay }

/** Ramos dos tipos prontos: cada um reaproveita o schema da rota de onde os dados vêm (mesmos padrões, mesmos números). */
function readyBranches<E extends z.ZodRawShape>(extra: E) {
    return [
        z.object({ relatorio: z.literal("meu_dia"), ...common, ...dashboardShape, ...extra }),
        z.object({ relatorio: z.literal("meus_resultados"), ...common, ...dashboardShape, ...extra }),
        z.object({ relatorio: z.literal("time"), ...common, ...dashboardShape, ...extra }),
        z.object({ relatorio: z.literal("resultados"), ...common, ...dashboardShape, ...extra }),
        z.object({ relatorio: z.literal("base"), ...common, ...dashboardShape, ...extra }),
        z.object({ relatorio: z.literal("campanhas"), ...common, ...dashboardShape, ...extra }),
        z.object({ relatorio: z.literal("relatorio_campanha"), ...common, ...campaignReportQuerySchema.shape, ...extra }),
        z.object({ relatorio: z.literal("agente_vendedor"), ...common, ...salesAgentShape, ...extra }),
        z.object({ relatorio: z.literal("classificador_oportunidades"), ...common, ...opportunitiesFilters.shape, ...extra }),
        z.object({ relatorio: z.literal("classificador_resultados"), ...common, ...resultsQuerySchema.shape, ...extra }),
    ] as const
}

export const reportPdfRequestSchema = z.discriminatedUnion("relatorio", [
    ...readyBranches({}),
    z.object({
        relatorio: z.literal("personalizado"),
        ...common,
        titulo: personalizadoTitle,
        periodoDescricao,
        secoes: z.array(customSectionSchema).min(1, "Informe ao menos uma seção").max(REPORT_LIMITS.secoes, `Até ${REPORT_LIMITS.secoes} seções`),
    }),
])
export type ReportPdfRequest = z.infer<typeof reportPdfRequestSchema>
export type ReportRequestOf<T extends ReportPdfRequest["relatorio"]> = Extract<ReportPdfRequest, { relatorio: T }>

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD)")

/** Campos só da planilha (ZC-89). */
const spreadsheetExtra = {
    formato: z.enum(SPREADSHEET_FORMATS, { error: "Formato inválido: use xlsx ou csv" }).default("xlsx"),
    /** CSV: número (a partir de 1) da tabela exportada; sem ele, a tabela com mais linhas. */
    secao: z.number().int().min(1, "Seção inválida").optional(),
    /** Tipos prontos: nomes das colunas mantidas nas tabelas (na ordem do relatório). */
    colunas: z.array(z.string().trim().min(1).max(60)).max(PLANILHA_LIMITS.colunas).optional(),
}

export const reportSpreadsheetRequestSchema = z.discriminatedUnion("relatorio", [
    ...readyBranches(spreadsheetExtra),
    z
        .object({
            relatorio: z.literal("personalizado"),
            ...common,
            ...spreadsheetExtra,
            titulo: personalizadoTitle,
            periodoDescricao,
            /** Início e fim dos dados (só no nome do arquivo). */
            de: isoDay.optional(),
            ate: isoDay.optional(),
            secoes: z.array(spreadsheetSectionSchema).min(1, "Informe ao menos uma seção").max(PLANILHA_LIMITS.secoes, `Até ${PLANILHA_LIMITS.secoes} seções`),
        })
        .superRefine((value, ctx) => {
            const cells = value.secoes.reduce((sum, section) => sum + (section.tipo === "tabela" ? section.linhas.length * section.colunas.length : section.tipo === "indicadores" ? section.itens.length * 2 : 1), 0)
            if (cells > PLANILHA_LIMITS.celulas) ctx.addIssue({ code: "custom", path: ["secoes"], message: `A planilha aceita até ${count(PLANILHA_LIMITS.celulas)} células; este pedido tem ${count(cells)}. Divida em mais de um arquivo.` })
        }),
])
export type ReportSpreadsheetRequest = z.infer<typeof reportSpreadsheetRequestSchema>

const day = (description: string) =>
    z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")
        .optional()
        .describe(description)
const ids = (description: string) => z.array(z.string()).optional().describe(description)

/**
 * Entrada achatada da ferramenta (o MCP e o assistente exigem um objeto): a rota valida de novo com
 * `reportPdfRequestSchema`, então cada tipo só aceita os campos que são dele.
 */
export const reportPdfToolInput = z.object({
    relatorio: z.enum(REPORT_TYPES).describe("Tipo do relatório (ver a descrição da ferramenta)."),
    titulo: z.string().max(REPORT_LIMITS.titulo).optional().describe("Título do relatório. Obrigatório no personalizado; nos outros, o padrão do tipo."),
    pedido: z.string().max(REPORT_LIMITS.pedido).optional().describe("O pedido da pessoa, como ela escreveu (vai para o cabeçalho)."),
    periodo: dashboardQuerySchema.shape.periodo.optional().describe("Dashboard: todo, hoje, 7d, 30d (padrão), mes ou personalizado (com de/ate)."),
    de: day("Início (AAAA-MM-DD): período personalizado do dashboard, recorte da campanha ou do Classificador."),
    ate: day("Fim (AAAA-MM-DD)."),
    campanha: ids("Ids de campanhas (filtro do dashboard e do Classificador)."),
    filial: ids('Ids de filiais (no relatorio_campanha aceita também "sem").'),
    regional: ids('relatorio_campanha: ids de regionais ou "sem".'),
    vendedor: ids('relatorio_campanha e classificador_oportunidades: ids de vendedores (no relatório da campanha aceita "sem").'),
    campanhaId: z.string().optional().describe("relatorio_campanha: id da campanha já disparada."),
    motivo: z.union([z.string(), z.array(z.string())]).optional().describe("agente_vendedor: motivo de repasse; classificador_resultados: lista de motivos da indicação."),
    destino: salesAgentDashboardQuerySchema.shape.destino.describe("agente_vendedor: vendedor ou bolsao."),
    cotacao: salesAgentDashboardQuerySchema.shape.cotacao.describe("agente_vendedor: com ou sem cotação."),
    segmento: salesAgentDashboardQuerySchema.shape.segmento.describe("agente_vendedor: segmento do cliente."),
    grupo: salesAgentDashboardQuerySchema.shape.grupo.describe("agente_vendedor: jogadas ou controle."),
    classe: ids("Classificador: nomes das classes."),
    recompra: opportunitiesQuerySchema.shape.recompra.describe("classificador_oportunidades: momento e/ou atrasado."),
    periodoDescricao: z.string().max(80).optional().describe("personalizado: período que os dados cobrem, em texto."),
    secoes: z.array(customSectionSchema).max(REPORT_LIMITS.secoes).optional().describe("personalizado: seções (indicadores, tabela ou texto) com os dados já consultados."),
})

/**
 * Entrada da ferramenta de planilha (ZC-89): a mesma do PDF, mais o formato, as colunas e a tabela do CSV. A rota
 * valida de novo com `reportSpreadsheetRequestSchema`.
 */
export const reportSpreadsheetToolInput = reportPdfToolInput.extend({
    formato: z.enum(SPREADSHEET_FORMATS).optional().describe('Formato do arquivo: "xlsx" (padrão, pedido de planilha) ou "csv" (quando a pessoa pedir CSV ou for importar em outro sistema).'),
    colunas: z.array(z.string().max(60)).max(PLANILHA_LIMITS.colunas).optional().describe("Tipos prontos: nomes das colunas a manter nas tabelas (as demais saem)."),
    secao: z.number().int().min(1).optional().describe("Só CSV: número (a partir de 1) da tabela a exportar, na ordem das tabelas do relatório. Sem ele, a tabela com mais linhas."),
    de: day("Início (AAAA-MM-DD): período personalizado do dashboard, recorte da campanha ou do Classificador; no personalizado, início dos dados (vai para o nome do arquivo)."),
    ate: day("Fim (AAAA-MM-DD)."),
    secoes: z.array(spreadsheetSectionSchema).max(PLANILHA_LIMITS.secoes).optional().describe("personalizado: seções (indicadores, tabela ou texto) com os dados já consultados, de qualquer ferramenta. Cada tabela vira uma aba."),
})
