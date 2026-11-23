import type { Trend } from "@/features/dashboard/utils/trend"
import type { ReportFormat, ReportType } from "./constants"

/**
 * Modelo do relatório, independente da fonte: os construtores convertem o DTO de cada serviço (ou as seções do
 * `personalizado`) neste formato, e o `ReportDocument` só desenha o que recebe.
 */

export type ReportCell = string | number | null

export interface ReportIndicator {
    rotulo: string
    /** `null` = sem dado (aparece "sem dado", nunca zero). */
    valor: number | string | null
    formato: ReportFormat
    /** Período anterior de mesmo tamanho, quando o serviço calcula. */
    anterior?: number | null
    tendencia?: Trend | null
}

export interface ReportColumn {
    rotulo: string
    formato: ReportFormat
    totalizar?: boolean
}

export type ReportSection =
    | { tipo: "indicadores"; titulo: string; itens: ReportIndicator[] }
    | {
          tipo: "tabela"
          titulo: string
          colunas: ReportColumn[]
          linhas: ReportCell[][]
          /** Linha de total calculada pela ferramenta (nunca informada pelo modelo); `null` sem coluna totalizada. */
          total: ReportCell[] | null
          /** Ex.: "Mostrando 2.000 de 2.431 clientes." */
          observacao?: string | null
      }
    | { tipo: "texto"; titulo?: string | null; texto: string }

export interface ReportFilterLine {
    rotulo: string
    valor: string
}

export interface ReportModel {
    tipo: ReportType
    titulo: string
    /** Texto do período ("30 dias · 25/10/2026 a 23/11/2026"); `null` = sem recorte de tempo. */
    periodo: string | null
    filtros: ReportFilterLine[]
    secoes: ReportSection[]
    /** Resumo curto para o agente explicar o conteúdo à pessoa. */
    resumo: string
}

/** Identidade visual resolvida para o documento. */
export interface ReportImage {
    data: Buffer
    format: "png" | "jpg"
    width: number
    height: number
}

export interface ReportBranding {
    empresaNome: string
    /** Cor da marca (tema da empresa, contraste AA com texto branco). */
    corPrimaria: string
    /** Detalhe (fio sob o título e barras de total); igual à primária quando a secundária não é válida. */
    corSecundaria: string
    logoEmpresa: ReportImage | null
    capa: ReportImage | null
    logoZaturno: ReportImage | null
    avisos: string[]
}

export interface ReportMeta {
    geradoEm: Date
    geradoPor: string
    pedido: string | null
}

/** Arquivo gerado, como volta para o assistente e o MCP. */
export interface ReportFileDto {
    id: string
    nome: string
    tamanho: number
    paginas: number
    contentType: "application/pdf"
}

export interface ReportPdfResponse {
    relatorio: { tipo: ReportType; titulo: string; periodo: string | null; resumo: string; avisos: string[] }
    /** `url`: assinada e curta (para o MCP, que não tem o cartão do chat). */
    arquivo: ReportFileDto & { url: string }
}
