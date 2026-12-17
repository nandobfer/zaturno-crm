import { reportPdfToolInput, reportSpreadsheetToolInput } from "@/features/reports/schemas"
import { routeTool, type McpToolDef } from "./define"

/**
 * Relatórios (ZC-30) e planilhas (ZC-89): as ferramentas montam o arquivo a partir dos mesmos painéis da tela (tipos
 * prontos) ou dos dados que o agente consultou em qualquer ferramenta (`personalizado`), guardam o arquivo e devolvem
 * URL curta. Sem permissão fixa na ferramenta: a rota exige a permissão da área de cada tipo (`personalizado` só exige
 * o acesso à empresa).
 */

const TIPOS = [
    "meu_dia",
    "meus_resultados",
    "time",
    "resultados",
    "base",
    "campanhas",
    "relatorio_campanha (precisa de campanhaId)",
    "agente_vendedor",
    "classificador_oportunidades (clientes no momento de recompra ou atrasados)",
    "classificador_resultados",
    "personalizado (você envia as seções, com dados que já consultou)",
].join(", ")

const FILTROS = "Filtros por tipo: dashboard aceita periodo/de/ate/campanha/filial; relatorio_campanha aceita campanhaId, de/ate, regional/filial/vendedor; agente_vendedor aceita os filtros da aba; Classificador aceita seus próprios filtros."

export const relatoriosTools: McpToolDef[] = [
    routeTool({
        name: "relatorio_pdf_gerar",
        title: "Gerar relatório em PDF",
        description: `Gera um relatório em PDF no padrão visual da empresa e devolve o link do arquivo. Tipos: ${TIPOS}. Use o tipo pronto sempre que existir: os números vêm dos mesmos painéis da tela. Fora do catálogo, use "personalizado" com tabelas, indicadores ou texto montados a partir de dados que você consultou (nunca invente números; totais de colunas marcadas com totalizar são calculados pelo servidor). ${FILTROS}`,
        dominio: "relatorios",
        risco: "read",
        permissoes: [],
        input: reportPdfToolInput,
        method: "POST",
        path: "/[slug]/reports/pdf",
        load: () => import("@/app/api/[slug]/reports/pdf/route"),
    }),
    routeTool({
        name: "relatorio_planilha_gerar",
        title: "Gerar planilha (XLSX ou CSV)",
        description: `Gera uma planilha para a pessoa baixar: XLSX (padrão quando ela pede "planilha"; uma aba por tabela ou bloco de indicadores, mais a aba "Sobre o relatório") ou CSV (quando ela pedir CSV ou for importar em outro sistema; leva uma tabela só, escolhida em secao ou a maior). Depois de entregar, ofereça o outro formato. Tipos: ${TIPOS}. Use o tipo pronto quando existir (números dos painéis da tela; colunas filtra as colunas das tabelas). Para qualquer outro dado (clientes, produtos, leads, campanhas, conversas...), consulte com as outras ferramentas e envie em "personalizado" as tabelas com os valores exatos que recebeu, cada coluna com o formato certo (numero, moeda, percentual, quantidade, data, minutos ou texto) e cada valor do tipo dele (número JSON como 1500.5 nas colunas numéricas, sem "R$", "%" nem vírgula; percentual 12.5 para 12,5%; data AAAA-MM-DD), até 5.000 linhas e 40 colunas por tabela; nunca invente números, e totais de colunas marcadas com totalizar são calculados pelo servidor. ${FILTROS} Ao responder, diga o nome do arquivo, o formato e o período, e repasse os avisos (ex.: linhas cortadas).`,
        dominio: "relatorios",
        risco: "read",
        permissoes: [],
        input: reportSpreadsheetToolInput,
        method: "POST",
        path: "/[slug]/reports/spreadsheet",
        load: () => import("@/app/api/[slug]/reports/spreadsheet/route"),
    }),
]
