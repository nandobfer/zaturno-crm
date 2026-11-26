import { reportPdfToolInput } from "@/features/reports/schemas"
import { routeTool, type McpToolDef } from "./define"

/**
 * Relatórios em PDF (ZC-30): a ferramenta monta o documento com a identidade visual da empresa (cores do tema, logo e
 * capa) e do Zaturno, guarda o arquivo e devolve URL curta. Sem permissão fixa na ferramenta: a rota exige a
 * permissão da área de cada tipo (`personalizado` só exige o acesso à empresa).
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

export const relatoriosTools: McpToolDef[] = [
    routeTool({
        name: "relatorio_pdf_gerar",
        title: "Gerar relatório em PDF",
        description: `Gera um relatório em PDF no padrão visual da empresa e devolve o link do arquivo. Tipos: ${TIPOS}. Use o tipo pronto sempre que existir: os números vêm dos mesmos painéis da tela. Fora do catálogo, use "personalizado" com tabelas, indicadores ou texto montados a partir de dados que você consultou (nunca invente números; totais de colunas marcadas com totalizar são calculados pelo servidor). Filtros por tipo: dashboard aceita periodo/de/ate/campanha/filial; relatorio_campanha aceita campanhaId, de/ate, regional/filial/vendedor; agente_vendedor aceita os filtros da aba; Classificador aceita seus próprios filtros.`,
        dominio: "relatorios",
        risco: "read",
        permissoes: [],
        input: reportPdfToolInput,
        method: "POST",
        path: "/[slug]/reports/pdf",
        load: () => import("@/app/api/[slug]/reports/pdf/route"),
    }),
]
