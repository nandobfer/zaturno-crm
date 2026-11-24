import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { classifyPriceImport, ufFromSheetName, type PriceImportContext } from '@/features/products/price-import'
import { readPriceSheets } from '@/features/products/utils/price-sheet'

const day = (value: string) => new Date(`${value}T00:00:00.000-03:00`)
const CONDITIONS = [
  { chave: 'a_vista', rotulo: 'À vista / 28dd' },
  { chave: '2x', rotulo: '2X' },
  { chave: '6x', rotulo: '6X' },
]
const COLUNAS = { cai: 'CAI', descricao: 'DESCRIÇÃO', preco_sell_in: 'PREÇO SELL IN', preco_minimo: 'Preço mínimo', a_vista_28dd: 'À vista / 28dd', '2x': '2X', '6x': '6X' }
const linha = (n: number, cai: unknown, avista: unknown, extra: Record<string, unknown> = {}) => ({ linha: n, celulas: { cai, descricao: `Pneu ${cai}`, preco_sell_in: 999, preco_minimo: 1000, a_vista_28dd: avista, '2x': null, '6x': null, ...extra } as Record<string, string | number | null> })

function ctx(over: Partial<PriceImportContext> = {}): PriceImportContext {
  return {
    conditions: CONDITIONS,
    vigenteDesde: day('2026-11-01'),
    products: new Map([
      ['132621', { id: 'p1', ativo: true, precos: [{ uf: 'PR', vigenteDesde: day('2026-10-01'), valores: { a_vista: 1595, '6x': 279 } }] }],
      ['230527', { id: 'p2', ativo: true, precos: [{ uf: '*', vigenteDesde: day('2026-01-01'), valores: { a_vista: 1400 } }] }],
      ['278029', { id: 'p3', ativo: true, precos: [{ uf: 'PR', vigenteDesde: day('2026-10-01'), valores: { a_vista: 1490 } }] }],
    ]),
    offers: [],
    ...over,
  }
}

describe('UF pelo nome da aba', () => {
  it('lê a sigla do começo do nome; TODAS = Todas as UFs; sem UF = null', () => {
    expect(ufFromSheetName('RS - TAB_OFC_ OUT_26')).toBe('RS')
    expect(ufFromSheetName('pr')).toBe('PR')
    expect(ufFromSheetName('TODAS')).toBe('*')
    expect(ufFromSheetName('BASE DIN.')).toBeNull()
    expect(ufFromSheetName('TOTAL')).toBeNull()
    expect(ufFromSheetName('XX - teste')).toBeNull()
  })
})

describe('nome só para conferência', () => {
  it('a coluna "Nome (conferência)" do modelo aparece na prévia, como a "DESCRIÇÃO" da tabela oficial', () => {
    const [sheet] = classifyPriceImport(
      [{ nome: 'PR', colunas: { sku: 'SKU', nome_conferencia: 'Nome (conferência)', a_vista_28dd: 'À vista / 28dd' }, linhas: [{ linha: 2, celulas: { sku: '230527', nome_conferencia: 'Pneu 230527', a_vista_28dd: 1450 } }] }],
      ctx(),
    )
    expect(sheet!.linhas[0]).toMatchObject({ sku: '230527', descricao: 'Pneu 230527', status: 'nova' })
  })
})

describe('classificação da tabela de preços', () => {
  it('casa as colunas pelas condições, ignora custo e classifica cada linha', () => {
    const [sheet] = classifyPriceImport(
      [
        {
          nome: 'PR - TAB_OFC_ OUT_26',
          colunas: COLUNAS,
          linhas: [
            linha(5, 132621, 1595, { '2x': 805, '6x': 279 }),
            linha(6, 230527, 'R$ 1.445,00'),
            linha(7, 278029, 1490),
            linha(8, 999999, 100),
            linha(9, 230527, 1),
            linha(10, null, null),
            linha(11, 326125, 'abc'),
          ],
        },
      ],
      ctx(),
    )
    expect(sheet!.uf).toBe('PR')
    expect(sheet!.condicoes).toEqual(['a_vista', '2x', '6x'])
    expect(sheet!.colunasIgnoradas).toEqual(['PREÇO SELL IN', 'Preço mínimo'])
    const byLine = Object.fromEntries(sheet!.linhas.map((row) => [row.linha, row]))
    expect(byLine[5]).toMatchObject({ status: 'atualizacao', valores: { a_vista: 1595, '2x': 805, '6x': 279 }, anteriores: { a_vista: 1595, '6x': 279 } })
    // PR sem preço próprio (só Todas as UFs) = preço novo; parcelada vazia = sem preço.
    expect(byLine[6]).toMatchObject({ status: 'nova', valores: { a_vista: 1445 }, anteriores: null })
    expect(byLine[7]!.status).toBe('sem_alteracao')
    expect(byLine[8]).toMatchObject({ status: 'erro', motivo: expect.stringContaining('não cadastrado') })
    expect(byLine[9]).toMatchObject({ status: 'erro', motivo: 'SKU repetido nesta aba' })
    expect(byLine[10]).toBeUndefined()
    expect(byLine[11]).toMatchObject({ status: 'erro', motivo: 'Valor inválido em "À vista / 28dd"' })
    expect(sheet!.totais).toEqual({ nova: 1, atualizacao: 1, sem_alteracao: 1, erro: 3, avisos: 0 })
  })

  it('abas sem UF, com UF repetida, sem SKU/CAI ou sem a coluna à vista são ignoradas com o motivo', () => {
    const sheets = classifyPriceImport(
      [
        { nome: 'BASE DIN.', colunas: {}, linhas: [] },
        { nome: 'SC', colunas: COLUNAS, linhas: [linha(5, 132621, 1455)] },
        { nome: 'SC - cópia', colunas: COLUNAS, linhas: [] },
        { nome: 'MG', colunas: { descricao: 'Descrição', a_vista_28dd: 'À vista / 28dd' }, linhas: [] },
        { nome: 'GO', colunas: { sku: 'SKU', '2x': '2X' }, linhas: [] },
      ],
      ctx(),
    )
    expect(sheets.map((sheet) => sheet.uf)).toEqual([null, 'SC', null, null, null])
    expect(sheets[0]!.motivo).toMatch(/Sem UF/)
    expect(sheets[2]!.motivo).toMatch(/UF repetida/)
    expect(sheets[3]!.motivo).toMatch(/SKU ou CAI/)
    expect(sheets[4]!.motivo).toMatch(/À vista \/ 28dd/)
  })

  it('alerta (sem bloquear) a oferta cujo desconto em R$ ou preço promocional passa do novo preço da UF', () => {
    const offers: PriceImportContext['offers'] = [
      { codigo: 'OF-0001', nome: 'Outubro', ufs: 'todas', itens: [{ productId: 'p2', linhas: [{ uf: '*', desconto: { tipo: 'valor', valor: 1500 }, condicoes: {} }] }] },
      { codigo: 'OF-0002', nome: 'Promo PR', ufs: ['PR'], itens: [{ productId: 'p2', linhas: [{ uf: '*', desconto: { tipo: 'preco_fixo', valor: 1450 }, condicoes: {} }] }] },
      { codigo: 'OF-0003', nome: 'Só SC', ufs: ['SC'], itens: [{ productId: 'p2', linhas: [{ uf: '*', desconto: { tipo: 'valor', valor: 2000 }, condicoes: {} }] }] },
      { codigo: 'OF-0004', nome: 'Percentual', ufs: 'todas', itens: [{ productId: 'p2', linhas: [{ uf: '*', desconto: { tipo: 'percentual', valor: 90 }, condicoes: {} }] }] },
    ]
    const [sheet] = classifyPriceImport([{ nome: 'PR', colunas: COLUNAS, linhas: [linha(5, 230527, 1445)] }], ctx({ offers }))
    const row = sheet!.linhas[0]!
    expect(row.status).toBe('nova')
    expect(row.avisos).toHaveLength(2)
    expect(row.avisos[0]).toMatch(/OF-0001.*desconto de R\$\s1\.500,00 é maior que o novo preço/)
    expect(row.avisos[1]).toMatch(/OF-0002.*preço promocional/)
    expect(sheet!.totais.avisos).toBe(1)
  })

  it('à vista 0 = grátis (ZC-35); 0 numa parcela do produto ativo é erro com o motivo; inativo segue como antes (#54)', () => {
    const products = new Map([
      ['132621', { id: 'p1', ativo: true, precos: [] }],
      ['230527', { id: 'p2', ativo: true, precos: [] }],
      ['278029', { id: 'p3', ativo: false, precos: [] }],
    ])
    const [sheet] = classifyPriceImport(
      [{ nome: 'PR', colunas: COLUNAS, linhas: [linha(5, 132621, 1595, { '6x': 0 }), linha(6, 230527, 0), linha(7, 278029, 1490, { '6x': 0 }), linha(8, 278029, 0)] }],
      ctx({ products }),
    )
    const [l5, l6, l7, l8] = sheet!.linhas
    expect(l5).toMatchObject({ status: 'erro', motivo: 'Informe um preço maior que R$ 0,00 ou deixe vazio ("6X")' })
    expect(l6).toMatchObject({ status: 'nova', valores: { a_vista: 0 } })
    expect(l7).toMatchObject({ status: 'nova', valores: { a_vista: 1490 } })
    expect(l8).toMatchObject({ status: 'erro', motivo: 'SKU repetido nesta aba' })
    expect(sheet!.totais).toMatchObject({ nova: 2, erro: 2 })
  })

  it('produto inativo com à vista 0 também grava grátis; à vista em branco continua obrigatório', () => {
    const products = new Map([
      ['278029', { id: 'p3', ativo: false, precos: [] }],
      ['230527', { id: 'p2', ativo: true, precos: [] }],
    ])
    const [sheet] = classifyPriceImport([{ nome: 'PR', colunas: COLUNAS, linhas: [linha(5, 278029, 0), linha(6, 230527, null, { '6x': 100 })] }], ctx({ products }))
    expect(sheet!.linhas[0]).toMatchObject({ status: 'nova', valores: { a_vista: 0 } })
    expect(sheet!.linhas[1]).toMatchObject({ status: 'erro', motivo: expect.stringMatching(/^Informe o preço "/) })
  })

  it('avisa a oferta cujo desconto em R$ fica igual ao novo preço (produto grátis na oferta)', () => {
    const offers: PriceImportContext['offers'] = [{ codigo: 'OF-0003', nome: 'Zera', ufs: 'todas', itens: [{ productId: 'p2', linhas: [{ uf: '*', desconto: { tipo: 'valor', valor: 1445 }, condicoes: {} }] }] }]
    const [sheet] = classifyPriceImport([{ nome: 'PR', colunas: COLUNAS, linhas: [linha(5, 230527, 1445)] }], ctx({ offers }))
    expect(sheet!.linhas[0]!.avisos).toEqual([expect.stringMatching(/OF-0003.*deixa o produto grátis na oferta com o novo preço/)])
  })
})

describe('condição sem coluna na planilha', () => {
  it('mantém o preço atual da UF nela (inclusive arquivada); célula vazia numa coluna que existe = sem preço', () => {
    const products = new Map([['132621', { id: 'p1', ativo: true, precos: [{ uf: 'PR', vigenteDesde: day('2026-10-01'), valores: { a_vista: 1595, '2x': 805, '6x': 279, '6xx': 280, velha: 1 } }] }]])
    const conditions = [...CONDITIONS, { chave: '6xx', rotulo: '6xx' }]
    const [sheet] = classifyPriceImport([{ nome: 'PR', colunas: COLUNAS, linhas: [linha(5, 132621, 1595, { '2x': 805 })] }], ctx({ products, conditions }))
    expect(sheet!.condicoesMantidas).toEqual(['6xx'])
    // 6X tem coluna e veio vazia: sai. 6xx e a arquivada não têm coluna: ficam.
    expect(sheet!.linhas[0]).toMatchObject({ status: 'atualizacao', valores: { a_vista: 1595, '2x': 805, '6xx': 280, velha: 1 } })
    expect(sheet!.linhas[0]!.valores['6x']).toBeUndefined()
  })

  it('nada muda quando a planilha repete o preço e só falta a coluna da condição nova', () => {
    const products = new Map([['132621', { id: 'p1', ativo: true, precos: [{ uf: 'PR', vigenteDesde: day('2026-10-01'), valores: { a_vista: 1595, '6xx': 280 } }] }]])
    const [sheet] = classifyPriceImport([{ nome: 'PR', colunas: COLUNAS, linhas: [linha(5, 132621, 1595)] }], ctx({ products, conditions: [...CONDITIONS, { chave: '6xx', rotulo: '6xx' }] }))
    expect(sheet!.linhas[0]!.status).toBe('sem_alteracao')
  })
})

describe('leitura da planilha no navegador', () => {
  it('localiza o cabeçalho pela coluna CAI (fora da linha 1) e numera as linhas como o Excel', () => {
    const workbook = XLSX.utils.book_new()
    const tabela = XLSX.utils.aoa_to_sheet([[null, 'Análise'], [], [null, 'CAI', 'DESCRIÇÃO', 'PREÇO SELL IN', 'À vista / 28dd', '6X'], [null, 132621, 'AGILIS 3', 1280.3, 1595, 279], [], [null, 230527, 'AGILIS 3 DT', 1187.4, 1445, 253]], { origin: 'A2' })
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Rótulos de Linha', 'Média'], [132621, 1269.8]]), 'BASE DIN.')
    XLSX.utils.book_append_sheet(workbook, tabela, 'PR - TAB_OFC_ OUT_26')
    const [base, pr] = readPriceSheets(workbook)
    expect(base).toEqual({ nome: 'BASE DIN.', colunas: {}, linhas: [] })
    expect(pr!.colunas).toEqual({ cai: 'CAI', descricao: 'DESCRIÇÃO', preco_sell_in: 'PREÇO SELL IN', a_vista_28dd: 'À vista / 28dd', '6x': '6X' })
    expect(pr!.linhas.map((row) => row.linha)).toEqual([5, 7])
    expect(pr!.linhas[0]!.celulas).toMatchObject({ cai: 132621, a_vista_28dd: 1595, '6x': 279 })
  })
})
