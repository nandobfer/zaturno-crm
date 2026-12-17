import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { buildSpreadsheetPlan, pickCsvTable, safeSheetName, ABOUT_SHEET_NAME, CUSTOM_NOTE } from '@/features/reports/spreadsheet/sheet-model'
import { panelQuantity, quantityFormat, renderXlsx, xlsxCell } from '@/features/reports/spreadsheet/render-xlsx'
import { renderCsv } from '@/features/reports/spreadsheet/render-csv'
import { periodFileKey, reportFileName } from '@/features/reports/services/report-file-service'
import { tableSection } from '@/features/reports/utils/format'
import type { ReportMeta, ReportModel, ReportSection } from '@/features/reports/types'

/**
 * Planilhas do relatório (ZC-89): XLSX com tipos de verdade e CSV para o Excel pt-BR, a partir do mesmo modelo do
 * PDF. Decisões do plano v1 (17/12/2026): CSV com `;` e decimal `,`, uma tabela por CSV, 5.000 linhas por tabela,
 * filtro de colunas.
 */

const meta: ReportMeta = { geradoEm: new Date('2026-11-23T15:30:00Z'), geradoPor: 'Ana Ribeiro', pedido: 'planilha de vendas' }

const vendas = tableSection(
  'Vendas por cliente',
  [
    { rotulo: 'Cliente', formato: 'texto' },
    { rotulo: 'Valor', formato: 'moeda', totalizar: true },
    { rotulo: 'Conversão', formato: 'percentual' },
    { rotulo: 'Itens', formato: 'quantidade', totalizar: true },
    { rotulo: 'Última compra', formato: 'data' },
    { rotulo: 'Atendimento', formato: 'minutos' },
  ],
  [
    ['Padaria São João; filial', 1234.5, 12.5, 3, '2026-11-20', 45],
    ['=SOMA(A1:A9)', 100, null, 1, '2026-11-02T10:00:00Z', null],
    ['@x "aspas"\nlinha', -50, 0, 2, null, 5],
  ],
)

const model = (secoes: ReportSection[], extra: Partial<ReportModel> = {}): ReportModel => ({
  tipo: 'personalizado',
  titulo: 'Vendas',
  periodo: 'Novembro de 2026',
  intervalo: { de: '2026-11-01', ate: '2026-11-30' },
  filtros: [{ rotulo: 'Filiais', valor: 'Centro' }],
  secoes,
  resumo: '3 clientes.',
  ...extra,
})

const indicadores: ReportSection = { tipo: 'indicadores', titulo: 'Resumo', itens: [{ rotulo: 'Receita', valor: 1334.5, formato: 'moeda', anterior: 1000 }, { rotulo: 'Conversão', valor: 30, formato: 'percentual', anterior: null }] }

const readBook = (buffer: Buffer) => XLSX.read(buffer, { type: 'buffer', cellNF: true, cellDates: false })

describe('XLSX', () => {
  const plan = buildSpreadsheetPlan(model([indicadores, vendas, { tipo: 'texto', titulo: 'Observação', texto: 'Clientes ativos.' }]), meta)
  const book = readBook(renderXlsx(plan))

  it('uma aba por seção de dados e "Sobre o relatório" por último', () => {
    expect(book.SheetNames).toEqual(['Resumo', 'Vendas por cliente', ABOUT_SHEET_NAME])
  })

  it('cabeçalho na linha 1, números como número, moeda/percentual/quantidade com formato e data como data', () => {
    const sheet = book.Sheets['Vendas por cliente']!
    expect(['A1', 'B1', 'C1', 'D1', 'E1', 'F1'].map((a) => sheet[a]!.v)).toEqual(['Cliente', 'Valor', 'Conversão', 'Itens', 'Última compra', 'Atendimento (min)'])
    expect(sheet.B2).toMatchObject({ t: 'n', v: 1234.5, z: '"R$" #,##0.00' })
    expect(sheet.C2).toMatchObject({ t: 'n', v: 0.125, z: '0.0%' })
    expect(sheet.D2).toMatchObject({ t: 'n', v: 3, z: '#,##0' })
    expect(sheet.E2!.t).toBe('n')
    expect(XLSX.SSF.format(sheet.E2!.z as string, sheet.E2!.v as number)).toBe('20/11/2026')
    // Hora em UTC que ainda é o mesmo dia em Brasília.
    expect(XLSX.SSF.format('dd/mm/yyyy', sheet.E3!.v as number)).toBe('02/11/2026')
    expect(sheet.F2).toMatchObject({ t: 'n', v: 45 })
    expect(sheet.B4).toMatchObject({ t: 'n', v: -50 })
  })

  it('F5: quantidade fracionada aparece com até 2 casas, como no painel; inteira sem casas', () => {
    expect(quantityFormat(3)).toBe('#,##0')
    expect(quantityFormat(1.5)).toBe('#,##0.0')
    expect(quantityFormat(1.25)).toBe('#,##0.00')
    expect(XLSX.SSF.format(quantityFormat(1.25), 1.25)).toBe('1.25')
    expect(XLSX.SSF.format(quantityFormat(1.001), 1.001)).toBe('1')
    // Mesmo arredondamento do painel: 1,005 aparece 1,01 lá, então a célula ganha 2 casas.
    expect(quantityFormat(1.005)).toBe('#,##0.00')
    expect(panelQuantity(1.005)).toBe(1.01)
    const cell = xlsxCell({ valor: 1.005, formato: 'quantidade', painel: true })!
    expect(XLSX.SSF.format(cell.z as string, cell.v as number)).toBe('1.01')
    // Em tabela, o valor original fica (a soma das células bate com o total).
    expect(xlsxCell({ valor: 1.005, formato: 'quantidade' })!.v).toBe(1.005)
  })

  it('formato por célula (metas mistas) vale na planilha', () => {
    const metas = { ...tableSection('Metas', [{ rotulo: 'Meta', formato: 'texto' }, { rotulo: 'Valor', formato: 'texto' }], [['Faturamento', 1234.56], ['Conversão', 12.5]]), formatos: [[null, 'moeda'], [null, 'percentual']] } as ReportSection
    const sheet = readBook(renderXlsx(buildSpreadsheetPlan(model([metas]), meta))).Sheets.Metas!
    expect(sheet.B2).toMatchObject({ t: 'n', v: 1234.56, z: '"R$" #,##0.00' })
    expect(sheet.B3).toMatchObject({ t: 'n', v: 0.125, z: '0.0%' })
    expect(sheet.C1!.v).toBe('Tipo de valor')
    expect([sheet.C2!.v, sheet.C3!.v]).toEqual(['Reais (R$)', 'Percentual (%)'])
  })

  it('célula sem dado fica vazia (nunca zero) e texto continua texto', () => {
    const sheet = book.Sheets['Vendas por cliente']!
    expect(sheet.C3).toBeUndefined()
    expect(sheet.E4).toBeUndefined()
    expect(sheet.C4).toMatchObject({ t: 'n', v: 0 })
    expect(sheet.A3).toMatchObject({ t: 's', v: '=SOMA(A1:A9)' })
    expect(sheet.A3!.f).toBeUndefined()
  })

  it('linha Total calculada pelo servidor, fora do filtro automático', () => {
    const sheet = book.Sheets['Vendas por cliente']!
    expect(sheet.A5!.v).toBe('Total')
    expect(sheet.B5).toMatchObject({ t: 'n', v: 1284.5 })
    expect(sheet.D5).toMatchObject({ t: 'n', v: 6 })
    expect(sheet['!autofilter']).toEqual({ ref: 'A1:F4' })
  })

  it('indicadores com valor e período anterior', () => {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets.Resumo!, { header: 1, raw: true })
    expect(rows).toEqual([['Indicador', 'Valor', 'Período anterior'], ['Receita', 1334.5, 1000], ['Conversão', 0.3]])
  })

  it('aba "Sobre" com período, filtros, autoria, pedido, origem e textos', () => {
    const rows = XLSX.utils.sheet_to_json<string[]>(book.Sheets[ABOUT_SHEET_NAME]!, { header: 1 })
    expect(rows[0]).toEqual(['Campo', 'Valor'])
    expect(rows).toEqual(
      expect.arrayContaining([
        ['Relatório', 'Vendas'],
        ['Período', 'Novembro de 2026'],
        ['Filiais', 'Centro'],
        ['Gerado em', '23/11/2026 12:30 (Brasília)'],
        ['Gerado por', 'Ana Ribeiro'],
        ['Pedido', 'planilha de vendas'],
        ['Origem dos dados', CUSTOM_NOTE],
        ['Observação', 'Clientes ativos.'],
      ]),
    )
  })

  it('nomes de aba seguros, até 31 caracteres e sem repetir', () => {
    const used = new Set<string>()
    expect(safeSheetName('Vendas: 2026/11 [Centro]?', used)).toBe('Vendas 2026 11 Centro')
    const long = 'Uma tabela com um nome bem comprido demais'
    const first = safeSheetName(long, used)
    const second = safeSheetName(long, used)
    expect(first.length).toBeLessThanOrEqual(31)
    expect(second).toMatch(/ \(2\)$/)
    expect(second.length).toBeLessThanOrEqual(31)
    const twins = buildSpreadsheetPlan(model([vendas, vendas]), meta)
    expect(twins.abas.map((sheet) => sheet.nome)).toEqual(['Vendas por cliente', 'Vendas por cliente (2)'])
  })

  it('filtro de colunas: só as pedidas, sem acento/caixa; nome desconhecido vira aviso', () => {
    const plan2 = buildSpreadsheetPlan(model([vendas]), meta, { colunas: ['cliente', 'VALOR', 'Desconto'] })
    expect(plan2.abas[0]!.cabecalho.map((column) => column.rotulo)).toEqual(['Cliente', 'Valor'])
    expect(plan2.abas[0]!.total!.map((cell) => cell.valor)).toEqual(['Total', 1284.5])
    expect(plan2.avisos).toEqual(['Não encontrei estas colunas no relatório: Desconto.'])
  })

  it('corta no limite de linhas, com observação e aviso', () => {
    const big = tableSection('Clientes', [{ rotulo: 'Cliente', formato: 'texto' }], Array.from({ length: 5003 }, (_, i) => [`C${i}`]))
    const cut = buildSpreadsheetPlan(model([big]), meta)
    expect(cut.abas[0]!.linhas).toHaveLength(5000)
    expect(cut.avisos).toEqual(['Clientes: Mostrando 5.000 de 5.003 linhas.'])
    expect(cut.sobre).toContainEqual(['Aviso', 'Clientes: Mostrando 5.000 de 5.003 linhas.'])
  })
})

describe('CSV (Excel pt-BR)', () => {
  const plan = buildSpreadsheetPlan(model([indicadores, vendas, tableSection('Pequena', [{ rotulo: 'Nome', formato: 'texto' }], [['Á']])]), meta)

  it('UTF-8 com BOM, separador ";", decimal ",", CRLF, sem linha de total e acentos preservados', () => {
    const { tabela } = pickCsvTable(plan)
    const buffer = renderCsv(tabela)
    expect([...buffer.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    const text = buffer.toString('utf8').slice(1)
    const lines = text.split('\r\n')
    expect(lines[0]).toBe('Cliente;Valor (R$);Conversão;Itens;Última compra;Atendimento (min)')
    expect(lines[1]).toBe('"Padaria São João; filial";1234,50;12,5%;3;20/11/2026;45')
    expect(text).not.toContain('Total')
    expect(lines.at(-1)).toBe('')
  })

  it('aspas quando o conteúdo exige e proteção contra fórmula; negativo numérico intacto', () => {
    const text = renderCsv(pickCsvTable(plan).tabela).toString('utf8')
    expect(text).toContain("'=SOMA(A1:A9);100,00;;1;02/11/2026;")
    expect(text).toContain(`"'@x ""aspas""\nlinha";-50,00;0%;2;;5`)
  })

  it('padrão: a tabela com mais linhas; as outras viram aviso com o número da seção', () => {
    const { tabela, avisos } = pickCsvTable(plan)
    expect(tabela.titulo).toBe('Vendas por cliente')
    expect(avisos).toEqual(['Este CSV tem só a tabela "Vendas por cliente". O relatório também tem "Pequena" (seção 2): peça outro CSV ou o XLSX.'])
  })

  it('secao escolhe a tabela; fora do intervalo → 400 claro', () => {
    expect(pickCsvTable(plan, 2).tabela.titulo).toBe('Pequena')
    expect(() => pickCsvTable(plan, 3)).toThrow('O relatório tem 2 tabelas; escolha a seção de 1 a 2.')
  })

  it('sem tabela: Indicador;Valor', () => {
    const only = buildSpreadsheetPlan(model([indicadores]), meta)
    const text = renderCsv(pickCsvTable(only).tabela).toString('utf8').slice(1)
    expect(text).toBe('Indicador;Valor\r\nReceita;1334,50\r\nConversão;30%\r\n')
  })
})

describe('nome do arquivo', () => {
  const now = new Date('2026-11-23T15:00:00Z')
  it('mês inteiro ou mês corrente até hoje → AAAA-MM', () => {
    expect(reportFileName('Resultados da empresa', periodFileKey({ de: '2026-10-01', ate: '2026-10-31' }, now), 'xlsx')).toBe('resultados-da-empresa-2026-10.xlsx')
    expect(periodFileKey({ de: '2026-11-01', ate: '2026-11-23' }, now)).toBe('2026-11')
  })
  it('intervalo qualquer, um dia e sem período', () => {
    expect(reportFileName('Desempenho do time', periodFileKey({ de: '2026-10-25', ate: '2026-11-23' }, now), 'csv')).toBe('desempenho-do-time-2026-10-25-a-2026-11-23.csv')
    expect(periodFileKey({ de: '2026-11-01', ate: '2026-11-05' }, now)).toBe('2026-11-01-a-2026-11-05')
    expect(periodFileKey({ de: '2026-11-20', ate: '2026-11-20' }, now)).toBe('2026-11-20')
    expect(periodFileKey(null, now)).toBe('2026-11-23')
  })
})
