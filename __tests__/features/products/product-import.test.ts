import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  products: [] as Array<Record<string, unknown>>,
  productBulk: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/products/services/catalog-events', () => ({ publishCatalogEvent: mocks.publish }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(mocks.products), bulkWrite: mocks.productBulk } }))

import * as XLSX from 'xlsx'
import { importProducts, productImportTemplate, validateProductImport } from '@/features/products/services/product-import-service'
import { sheetToRows } from '@/features/spreadsheet-import/utils/spreadsheet'
import { companyCtx } from '../../helpers/auth'
import { basePrices } from '../../helpers/product-prices'

type Op = { updateOne: { update: { $set: Record<string, unknown> } } }

const ctx = companyCtx(['admin'])
const PNEU = { sku: 'SKU-1', nome: 'Pneu', descricao: 'Radial', categoria: 'Pneus', unidade: 'un', ativo: true, precos: basePrices(100) }
const same = { sku: 'sku-1', nome: 'Pneu', descricao: 'Radial', categoria: 'Pneus', unidade: 'un', preco: '100', ativo: 'Sim' }
const future = new Date(Date.now() + 10 * 86_400_000)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.products = [PNEU, { ...PNEU, sku: 'SKU-2', nome: 'Óleo', ativo: false }]
})

describe('carga de produtos por planilha comparada com o cadastro', () => {
  it('linha igual ao cadastro é "sem alteração" e não é gravada', async () => {
    const { rows, totais } = await validateProductImport(ctx, [same])

    expect(rows[0]).toMatchObject({ status: 'sem_alteracao' })
    expect(rows[0].dados.antes).toBeUndefined()
    expect(totais.sem_alteracao).toBe(1)
    expect(await importProducts(ctx, [same])).toMatchObject({ criadas: 0, atualizadas: 0, recusadas: 0 })
    expect(mocks.productBulk).not.toHaveBeenCalled()
  })

  it('célula em branco mantém o gravado: não reativa produto inativo nem apaga descrição, categoria ou preço', async () => {
    const { rows } = await validateProductImport(ctx, [{ sku: 'SKU-2', nome: 'Óleo 15W40' }])

    expect(rows[0]).toMatchObject({ status: 'atualizacao', aviso: 'Produto inativo: é atualizado e continua inativo' })
    expect(rows[0].dados).toMatchObject({ descricao: 'Radial', categoria: 'Pneus', unidade: 'un', ativo: false, preco: 100, antes: { nome: 'Óleo' } })

    await importProducts(ctx, [{ sku: 'SKU-2', nome: 'Óleo 15W40' }])
    const set = (mocks.productBulk.mock.calls[0]![0] as Op[])[0]!.updateOne.update.$set
    expect(set).toMatchObject({ nome: 'Óleo 15W40', descricao: 'Radial', categoria: 'Pneus', ativo: false })
    expect(set.precos).toEqual(PNEU.precos)
  })

  it('preço que muda mostra o anterior e avisa UF com preço próprio, UF sem preço e preços agendados', async () => {
    mocks.products = [
      {
        ...PNEU,
        precos: [
          ...basePrices(100),
          { uf: 'SC', vigenteDesde: new Date(0), valores: { a_vista: 120 } },
          // Linha da UF sem o à vista = sem preço na UF (não é "preço próprio").
          { uf: 'RS', vigenteDesde: new Date(0), valores: { '2x': 60 } },
          { uf: '*', vigenteDesde: future, valores: { a_vista: 130 } },
          { uf: 'PR', vigenteDesde: future, valores: { a_vista: 125 } },
        ],
      },
    ]

    const { rows } = await validateProductImport(ctx, [{ ...same, preco: '110' }])
    const avisos = rows[0].aviso!.split(' · ')

    expect(rows[0]).toMatchObject({ status: 'atualizacao', dados: { preco: 110, antes: { preco: 100 } } })
    expect(avisos[0]).toBe('Tem preço próprio em SC: lá continua valendo o preço da UF')
    expect(avisos[1]).toBe('Sem preço em RS: a planilha não muda isso (só "Todas as UFs")')
    expect(avisos[2]).toMatch(/^Há preço agendado para \d{2}\/\d{2}\/\d{4}, que substitui este a partir dessa data$/)
    expect(avisos[3]).toMatch(/^Preço agendado em PR para \d{2}\/\d{2}\/\d{4}: a partir dessa data lá vale o preço da UF$/)
  })

  it('modelo traz a aba Instruções depois da aba de dados, que é a única lida', () => {
    const workbook = XLSX.read(productImportTemplate())

    expect(workbook.SheetNames).toEqual(['Produtos', 'Instruções'])
    expect(XLSX.utils.sheet_to_json<string[]>(workbook.Sheets['Instruções']!, { header: 1 }).flat().join(' ')).toContain('Para apagar a descrição ou a categoria, use a tela do produto')
    expect(Object.keys(sheetToRows(workbook)[0]!)).toEqual(['sku', 'nome', 'descricao', 'categoria', 'unidade', 'preco', 'ativo'])
  })

  it('produto novo exige nome e preço; preço inválido e SKU repetido continuam erro', async () => {
    const { rows } = await validateProductImport(ctx, [
      { sku: 'NOVO', nome: 'Filtro', preco: '' },
      { sku: 'NOVO2', preco: '10' },
      { sku: 'NOVO3', nome: 'Filtro', preco: 'abc' },
      { sku: 'NOVO4', nome: 'Filtro', preco: '10' },
      { sku: 'novo4', nome: 'Filtro', preco: '10' },
    ])

    expect(rows.map((row) => row.motivo ?? row.status)).toEqual(['Preço obrigatório para produto novo', 'Nome do produto obrigatório', 'Preço inválido', 'nova', 'SKU repetido na planilha'])
    expect(rows[3].dados).toMatchObject({ unidade: 'un', ativo: true, preco: 10 })
  })

  it('critério 6: produto ativo com preço 0 é erro com o motivo e só as válidas são gravadas; inativo com 0 passa (#54)', async () => {
    const linhas = [
      { sku: 'QA-0001', nome: 'Produto QA', preco: '0' },
      { sku: 'QA-0002', nome: 'Rascunho', preco: '0', ativo: 'Não' },
      { sku: 'SKU-2', nome: 'Óleo', ativo: 'Sim', preco: '0' },
      { sku: 'QA-0003', nome: 'Válido', preco: '15' },
    ]
    const { rows } = await validateProductImport(ctx, linhas)
    expect(rows.map((row) => row.motivo ?? row.status)).toEqual(['Produto ativo precisa de preço maior que R$ 0,00', 'nova', 'Produto ativo precisa de preço maior que R$ 0,00', 'nova'])

    const result = await importProducts(ctx, linhas)
    expect(result).toMatchObject({ criadas: 2, recusadas: 2 })
    const skus = (mocks.productBulk.mock.calls[0]![0] as Array<{ updateOne: { filter: { sku: string } } }>).map((op) => op.updateOne.filter.sku)
    expect(skus).toEqual(['QA-0002', 'QA-0003'])
  })

  it('reativar pela planilha um produto já salvo com preço 0, sem informar preço, é erro (#54)', async () => {
    mocks.products = [{ ...PNEU, sku: 'SKU-2', nome: 'Óleo', ativo: false, precos: basePrices(0) }]
    const { rows } = await validateProductImport(ctx, [{ sku: 'SKU-2', ativo: 'Sim' }])
    expect(rows[0]).toMatchObject({ status: 'erro', motivo: 'Produto ativo precisa de preço maior que R$ 0,00' })
  })
})
