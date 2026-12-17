import { DomainError } from "@/lib/auth/company-route"
import { PLANILHA_LIMITS, type ReportFormat } from "../constants"
import type { PermissionKey } from "@/lib/permissions/catalog"
import type { ReportCell, ReportMeta, ReportModel, ReportSection, SpreadsheetSheetInfo } from "../types"
import { formatDateTimeBr, tableSection } from "../utils/format"

/**
 * Planilha do relatório (ZC-89): o MESMO `ReportModel` do PDF (mesmos serviços, mesmos números) vira abas planas.
 * Cada seção de tabela ou de indicadores é uma aba com o cabeçalho na linha 1; a última aba, "Sobre o relatório",
 * leva período, filtros, autoria, pedido, avisos e os textos. O CSV leva uma tabela só (decisão D3 do plano v1).
 */

export interface SheetCell {
    valor: ReportCell
    formato: ReportFormat
    /**
     * Indicador que reproduz um número do painel: a quantidade sai arredondada como lá (1,005 → 1,01). Nas tabelas
     * fica o valor original, para a soma das células bater com o total calculado pelo servidor.
     */
    painel?: boolean
}

export interface SheetTable {
    /** Nome da aba (seguro e único). */
    nome: string
    titulo: string
    cabecalho: Array<{ rotulo: string; formato: ReportFormat }>
    linhas: SheetCell[][]
    /** Linha de total calculada pelo servidor (só no XLSX). */
    total: SheetCell[] | null
    tipo: "tabela" | "indicadores"
    /** Permissão além da do tipo que os dados desta aba exigem (ex.: ranking); vai para o registro só se a aba entra no arquivo. */
    exige?: PermissionKey | null
}

export interface SpreadsheetPlan {
    abas: SheetTable[]
    /** Aba "Sobre o relatório": pares campo → valor. */
    sobre: Array<[string, string]>
    avisos: string[]
}

export const ABOUT_SHEET_NAME = "Sobre o relatório"
export const CUSTOM_NOTE = "Montado pelo assistente com dados consultados na conversa."
const SHEET_NAME_MAX = 31

/** Texto comparável (sem acento, caixa e espaços extras) para casar nomes de colunas. */
const normalize = (text: string) =>
    text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()

/** Nome de aba válido no Excel: sem `[]:*?/\`, até 31 caracteres e sem repetir (a repetida ganha " (2)"). */
export function safeSheetName(title: string, used: Set<string>): string {
    const base = title.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().replace(/^'+|'+$/g, "") || "Dados"
    let name = base.slice(0, SHEET_NAME_MAX).trim()
    for (let n = 2; used.has(normalize(name)); n++) {
        const suffix = ` (${n})`
        name = `${base.slice(0, SHEET_NAME_MAX - suffix.length).trim()}${suffix}`
    }
    used.add(normalize(name))
    return name
}

type TableSectionT = Extract<ReportSection, { tipo: "tabela" }>

/** Mantém só as colunas pedidas (na ordem do relatório); a tabela sem nenhuma delas sai. */
function filterColumns(secoes: ReportSection[], colunas: readonly string[] | undefined): { secoes: ReportSection[]; avisos: string[] } {
    if (!colunas?.length) return { secoes, avisos: [] }
    const wanted = new Set(colunas.map(normalize))
    const found = new Set<string>()
    const out: ReportSection[] = []
    for (const section of secoes) {
        if (section.tipo !== "tabela") {
            out.push(section)
            continue
        }
        const keep = section.colunas.map((column, index) => ({ column, index })).filter(({ column }) => wanted.has(normalize(column.rotulo)))
        keep.forEach(({ column }) => found.add(normalize(column.rotulo)))
        if (!keep.length) continue
        const kept = tableSection(section.titulo, keep.map(({ column }) => column), section.linhas.map((row) => keep.map(({ index }) => row[index] ?? null)), section.observacao ?? null)
        out.push({ ...kept, formatos: section.formatos ? section.formatos.map((row) => keep.map(({ index }) => row[index] ?? null)) : null, exige: section.exige ?? null })
    }
    const missing = colunas.filter((name) => !found.has(normalize(name)))
    return { secoes: out, avisos: missing.length ? [`Não encontrei estas colunas no relatório: ${missing.join(", ")}.`] : [] }
}

/** Corta a tabela no limite de linhas da planilha, com a observação "Mostrando N de M linhas". */
function cutRows(section: TableSectionT, limit: number): TableSectionT {
    if (section.linhas.length <= limit) return section
    const total = section.linhas.length
    const observacao = `Mostrando ${limit.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")} linhas.`
    const cut = tableSection(section.titulo, section.colunas, section.linhas.slice(0, limit), observacao)
    return { ...cut, formatos: section.formatos ? section.formatos.slice(0, limit) : null, exige: section.exige ?? null }
}

/** Unidade de cada linha quando a coluna mistura formatos (ex.: metas em reais, percentual ou contagem). */
export const VALUE_KIND_HEADER = "Tipo de valor"
const VALUE_KIND_LABEL: Record<ReportFormat, string> = {
    moeda: "Reais (R$)",
    percentual: "Percentual (%)",
    numero: "Número",
    quantidade: "Quantidade",
    minutos: "Minutos",
    data: "Data",
    texto: "Texto",
}

function tableSheet(section: TableSectionT, used: Set<string>): SheetTable {
    // Formato da célula quando a coluna mistura formatos (metas da campanha); senão, o da coluna.
    const cell = (row: ReportCell[], r: number | null) => row.map((valor, index): SheetCell => ({ valor: valor ?? null, formato: (r === null ? null : section.formatos?.[r]?.[index]) ?? section.colunas[index]?.formato ?? "texto" }))
    // Com formatos por célula, o cabeçalho não diz a unidade: a coluna "Tipo de valor" diz em cada linha (CSV e XLSX).
    // Só quando alguma coluna mantida tem unidade por linha (um filtro que deixou só "Meta" não ganha a coluna).
    const mixed = Boolean(section.formatos?.some((row) => row.some(Boolean)))
    const kindOf = (r: number): SheetCell => {
        const formato = section.formatos?.[r]?.find((item): item is ReportFormat => Boolean(item))
        return { valor: formato ? VALUE_KIND_LABEL[formato] : null, formato: "texto" }
    }
    return {
        nome: safeSheetName(section.titulo, used),
        titulo: section.titulo,
        tipo: "tabela",
        cabecalho: [...section.colunas.map((column) => ({ rotulo: column.rotulo, formato: column.formato })), ...(mixed ? [{ rotulo: VALUE_KIND_HEADER, formato: "texto" as const }] : [])],
        linhas: section.linhas.map((row, r) => [...cell(row, r), ...(mixed ? [kindOf(r)] : [])]),
        total: section.total ? [...cell(section.total, null), ...(mixed ? [{ valor: null, formato: "texto" as const }] : [])] : null,
        exige: section.exige ?? null,
    }
}

function indicatorsSheet(section: Extract<ReportSection, { tipo: "indicadores" }>, used: Set<string>): SheetTable {
    const withPrevious = section.itens.some((item) => item.anterior !== undefined && item.anterior !== null)
    return {
        nome: safeSheetName(section.titulo, used),
        titulo: section.titulo,
        tipo: "indicadores",
        cabecalho: [{ rotulo: "Indicador", formato: "texto" }, { rotulo: "Valor", formato: "texto" }, ...(withPrevious ? [{ rotulo: "Período anterior", formato: "texto" as const }] : [])],
        linhas: section.itens.map((item) => [
            { valor: item.rotulo, formato: "texto" },
            { valor: item.valor, formato: item.formato, painel: true },
            ...(withPrevious ? [{ valor: item.anterior ?? null, formato: item.formato, painel: true }] : []),
        ]),
        total: null,
    }
}

interface PlanOptions {
    colunas?: readonly string[]
    /** Linhas por tabela (padrão: `PLANILHA_LIMITS.linhasPorTabela`). */
    limite?: number
}

/** Abas da planilha a partir do modelo do relatório. */
export function buildSpreadsheetPlan(model: ReportModel, meta: ReportMeta, options: PlanOptions = {}): SpreadsheetPlan {
    const limit = options.limite ?? PLANILHA_LIMITS.linhasPorTabela
    const filtered = filterColumns(model.secoes, options.colunas)
    const avisos = [...filtered.avisos]
    const used = new Set<string>([normalize(ABOUT_SHEET_NAME)])
    const abas: SheetTable[] = []
    const textos: Array<[string, string]> = []
    for (const raw of filtered.secoes) {
        if (raw.tipo === "texto") {
            textos.push([raw.titulo || "Observação", raw.texto])
            continue
        }
        if (raw.tipo === "indicadores") {
            abas.push(indicatorsSheet(raw, used))
            continue
        }
        const section = cutRows(raw, limit)
        if (section.observacao) avisos.push(`${section.titulo}: ${section.observacao}`)
        abas.push(tableSheet(section, used))
    }
    const sobre: Array<[string, string]> = [
        ["Relatório", model.titulo],
        ["Período", model.periodo ?? "Sem recorte de período"],
        ...model.filtros.map((line): [string, string] => [line.rotulo, line.valor]),
        ["Gerado em", `${formatDateTimeBr(meta.geradoEm)} (Brasília)`],
        ["Gerado por", meta.geradoPor],
        ...(meta.pedido ? [["Pedido", meta.pedido] as [string, string]] : []),
        ...(model.tipo === "personalizado" ? [["Origem dos dados", CUSTOM_NOTE] as [string, string]] : []),
        ...avisos.map((aviso): [string, string] => ["Aviso", aviso]),
        ...textos,
    ]
    return { abas, sobre, avisos }
}

export const sheetInfo = (sheet: SheetTable): SpreadsheetSheetInfo => ({ nome: sheet.nome, linhas: sheet.linhas.length, colunas: sheet.cabecalho.length })

/**
 * Tabela do CSV (uma só): a de número `secao` entre as tabelas, ou a com mais linhas; sem tabela, os indicadores
 * (`Indicador;Valor`). As demais viram aviso, para a pessoa pedir outro CSV ou o XLSX.
 */
export function pickCsvTable(plan: SpreadsheetPlan, secao?: number): { tabela: SheetTable; avisos: string[] } {
    const tables = plan.abas.filter((sheet) => sheet.tipo === "tabela")
    if (secao !== undefined && (secao < 1 || secao > tables.length)) {
        throw new DomainError(400, tables.length ? `O relatório tem ${tables.length} ${tables.length === 1 ? "tabela" : "tabelas"}; escolha a seção de 1 a ${tables.length}.` : "Este relatório não tem tabela para escolher; peça o CSV sem seção ou o XLSX.", "REPORT_CSV_SECTION")
    }
    if (!tables.length) {
        const indicators = plan.abas.filter((sheet) => sheet.tipo === "indicadores")
        if (!indicators.length) throw new DomainError(400, "Este relatório não tem tabela nem indicadores para o CSV; peça o XLSX.", "REPORT_CSV_EMPTY")
        const prefix = indicators.length > 1
        return {
            tabela: {
                nome: indicators[0]!.nome,
                titulo: indicators[0]!.titulo,
                tipo: "indicadores",
                cabecalho: [{ rotulo: "Indicador", formato: "texto" }, { rotulo: "Valor", formato: "texto" }],
                linhas: indicators.flatMap((sheet) => sheet.linhas.map((row) => [{ valor: prefix ? `${sheet.titulo} · ${row[0]!.valor}` : row[0]!.valor, formato: "texto" as const }, row[1]!])),
                total: null,
            },
            avisos: [],
        }
    }
    const index = secao !== undefined ? secao - 1 : tables.reduce((best, sheet, i) => (sheet.linhas.length > tables[best]!.linhas.length ? i : best), 0)
    const tabela = tables[index]!
    const others = tables.map((sheet, i) => ({ sheet, n: i + 1 })).filter(({ n }) => n !== index + 1)
    const avisos = others.length
        ? [`Este CSV tem só a tabela "${tabela.titulo}". O relatório também tem ${others.map(({ sheet, n }) => `"${sheet.titulo}" (seção ${n})`).join(", ")}: peça outro CSV ou o XLSX.`]
        : []
    return { tabela, avisos }
}
