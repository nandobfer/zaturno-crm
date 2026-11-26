import { z } from "zod"
import { campaignReportQuerySchema, dashboardQuerySchema, salesAgentDashboardQuerySchema } from "@/features/dashboard/schemas"
import { opportunitiesQuerySchema, resultsQuerySchema } from "@/features/classificador/schemas"
import { REPORT_FORMATS, REPORT_LIMITS, REPORT_TYPES, SUMMABLE_FORMATS } from "./constants"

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
const cell = z.union([z.string().max(300, "Célula com até 300 caracteres"), z.number().finite(), z.null()])

const indicatorsSection = z.object({
    tipo: z.literal("indicadores"),
    titulo: label(80),
    itens: z
        .array(z.object({ rotulo: label(60), valor: z.union([z.number().finite(), z.string().max(60), z.null()]), formato: format }))
        .min(1, "Informe ao menos um indicador")
        .max(REPORT_LIMITS.indicadores, `Até ${REPORT_LIMITS.indicadores} indicadores por seção`),
})

const tableSection = z
    .object({
        tipo: z.literal("tabela"),
        titulo: label(80),
        colunas: z
            .array(z.object({ rotulo: label(40), formato: format, totalizar: z.boolean().optional() }))
            .min(1, "Informe ao menos uma coluna")
            .max(REPORT_LIMITS.colunas, `Até ${REPORT_LIMITS.colunas} colunas por tabela`),
        linhas: z.array(z.array(cell)).max(REPORT_LIMITS.linhasPorTabela, `Até ${REPORT_LIMITS.linhasPorTabela} linhas por tabela`),
    })
    .superRefine((value, ctx) => {
        value.linhas.forEach((row, index) => {
            if (row.length !== value.colunas.length) ctx.addIssue({ code: "custom", path: ["linhas", index], message: `A linha ${index + 1} tem ${row.length} células; a tabela tem ${value.colunas.length} colunas.` })
        })
        value.colunas.forEach((column, index) => {
            if (column.totalizar && !SUMMABLE_FORMATS.has(column.formato)) ctx.addIssue({ code: "custom", path: ["colunas", index, "totalizar"], message: "Só colunas de número, moeda ou quantidade podem ser totalizadas." })
        })
    })

const textSection = z.object({ tipo: z.literal("texto"), titulo: label(80).optional(), texto: label(REPORT_LIMITS.texto) })

export const customSectionSchema = z.discriminatedUnion("tipo", [indicatorsSection, tableSection, textSection])
export type CustomSection = z.infer<typeof customSectionSchema>

const opportunitiesFilters = opportunitiesQuerySchema.omit({ offset: true, limit: true })

export const reportPdfRequestSchema = z.discriminatedUnion("relatorio", [
    z.object({ relatorio: z.literal("meu_dia"), ...common, ...dashboardQuerySchema.shape }),
    z.object({ relatorio: z.literal("meus_resultados"), ...common, ...dashboardQuerySchema.shape }),
    z.object({ relatorio: z.literal("time"), ...common, ...dashboardQuerySchema.shape }),
    z.object({ relatorio: z.literal("resultados"), ...common, ...dashboardQuerySchema.shape }),
    z.object({ relatorio: z.literal("base"), ...common, ...dashboardQuerySchema.shape }),
    z.object({ relatorio: z.literal("campanhas"), ...common, ...dashboardQuerySchema.shape }),
    z.object({ relatorio: z.literal("relatorio_campanha"), ...common, ...campaignReportQuerySchema.shape }),
    z.object({ relatorio: z.literal("agente_vendedor"), ...common, ...salesAgentDashboardQuerySchema.shape }),
    z.object({ relatorio: z.literal("classificador_oportunidades"), ...common, ...opportunitiesFilters.shape }),
    z.object({ relatorio: z.literal("classificador_resultados"), ...common, ...resultsQuerySchema.shape }),
    z.object({
        relatorio: z.literal("personalizado"),
        ...common,
        titulo: z.string().trim().min(3, "Informe o título do relatório").max(REPORT_LIMITS.titulo, `Título com até ${REPORT_LIMITS.titulo} caracteres`),
        /** Texto livre do período que os dados cobrem ("Outubro de 2026"). */
        periodoDescricao: z.string().trim().max(80, "Período com até 80 caracteres").optional(),
        secoes: z.array(customSectionSchema).min(1, "Informe ao menos uma seção").max(REPORT_LIMITS.secoes, `Até ${REPORT_LIMITS.secoes} seções`),
    }),
])
export type ReportPdfRequest = z.infer<typeof reportPdfRequestSchema>
export type ReportRequestOf<T extends ReportPdfRequest["relatorio"]> = Extract<ReportPdfRequest, { relatorio: T }>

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
