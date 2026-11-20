import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  existing: [] as Array<Record<string, unknown>>,
  overlaps: [] as Array<Record<string, unknown>>,
  products: [] as Array<Record<string, unknown>>,
  campaigns: [] as Array<Record<string, unknown>>,
  conditions: [] as Array<Record<string, unknown>>,
  bulk: vi.fn(),
  productBulk: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/products/services/catalog-events', () => ({ publishCatalogEvent: mocks.publish }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain([{ _id: '111111111111111111111111', codigo: 'CWB', nome: 'Curitiba', uf: 'PR', ativa: true }, { _id: '222222222222222222222222', codigo: 'FLN', nome: 'Florianópolis', uf: 'SC', ativa: true }]) } }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { find: () => chain(mocks.campaigns) } }))
vi.mock('@/lib/db/models/PaymentCondition', () => ({ PaymentCondition: { find: () => chain(mocks.conditions) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(mocks.products), bulkWrite: mocks.productBulk } }))
vi.mock('@/lib/db/models/Offer', () => ({
  Offer: { find: (filter: Record<string, unknown>) => chain('itens.productId' in filter ? mocks.overlaps : mocks.existing), bulkWrite: mocks.bulk },
}))

import { POST as validateRoute } from '@/app/api/[slug]/offers/import/validate/route'
import { POST as importRoute } from '@/app/api/[slug]/offers/import/route'
import { POST as validateProductsRoute } from '@/app/api/[slug]/products/import/validate/route'
import { POST as importProductsRoute } from '@/app/api/[slug]/products/import/route'
import * as XLSX from 'xlsx'
import { offerImportTemplate } from '@/features/offers/services/offer-import-service'
import { companyCtx, IDS } from '../../helpers/auth'
import { basePrices } from '../../helpers/product-prices'

const PNEU = 'd0000000000000000000000d'
const OLEO = 'd1111111111111111111111d'
const ITEM = 'e0000000000000000000000e'
const params = { params: Promise.resolve({ slug: 'acme' }) }
const req = (rows: unknown[]) => new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ arquivoNome: 'planilha.xlsx', rows }) })
const row = (over: Record<string, unknown> = {}) => ({
  codigo_oferta: 'OF-10',
  nome: 'Promo outubro',
  ativa: 'Sim',
  vigencia_inicio: '01/10/2026',
  vigencia_fim: '31/10/2026',
  filiais: 'todas',
  sku: 'SKU-1',
  tipo_de_desconto: '%',
  desconto: '10',
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.existing = []
  mocks.overlaps = []
  mocks.campaigns = []
  mocks.conditions = []
  mocks.products = [
    { _id: PNEU, sku: 'SKU-1', nome: 'Pneu', precos: basePrices(100), ativo: true },
    { _id: OLEO, sku: 'SKU-2', nome: 'Óleo', precos: basePrices(50), ativo: true },
  ]
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
})

/** Oferta OF-10 gravada exatamente como `row()` (mesmos dados, PNEU com 10%). */
const storedOffer = (over: Record<string, unknown> = {}) => ({
  _id: 'f0000000000000000000000f',
  codigo: 'OF-10',
  nome: 'Promo outubro',
  descricao: '',
  ativa: true,
  vigencia: { inicio: new Date('2026-10-01T03:00:00.000Z'), fim: new Date('2026-11-01T02:59:59.999Z') },
  filiais: 'todas',
  itens: [{ _id: ITEM, productId: PNEU, desconto: { tipo: 'percentual', valor: 10 } }],
  ...over,
})
const statuses = (data: { rows: Array<{ status: string }> }) => data.rows.map((r) => r.status)

describe('carga de ofertas por planilha', () => {
  it('linhas inválidas aparecem na prévia com o motivo; produto inexistente derruba só a linha dele (#256)', async () => {
    const res = await validateRoute(
      req([
        row(),
        row({ codigo_oferta: 'OF-2', tipo_de_desconto: 'Bônus' }),
        row({ codigo_oferta: 'OF-3', vigencia_inicio: '31/09/2026' }),
        row({ codigo_oferta: 'OF-4', filiais: 'XYZ' }),
        row({ sku: 'SKU-1' }),
        row({ codigo_oferta: 'OF-5', sku: 'SKU-2', tipo_de_desconto: 'R$', desconto: '8' }),
        row({ codigo_oferta: 'OF-5', sku: 'NAO-EXISTE', tipo_de_desconto: 'R$', desconto: '1' }),
      ]),
      params,
    )
    const { data } = await res.json()
    expect(statuses(data)).toEqual(['nova', 'erro', 'erro', 'erro', 'erro', 'nova', 'erro'])
    expect(data.rows[1].motivo).toContain('Tipo de desconto inválido')
    expect(data.rows[2].motivo).toContain('Vigência inválida')
    expect(data.rows[3].motivo).toContain('XYZ')
    expect(data.rows[4].motivo).toContain('Produto repetido')
    expect(data.rows[6].motivo).toBe('Produto não cadastrado: NAO-EXISTE. Cadastre em Produtos e importe de novo.')
    expect(data.totais).toMatchObject({ nova: 2, erro: 5 })
  })

  it('todos os erros de produto e desconto aparecem de uma vez, cada um na sua linha, e a oferta grava o resto', async () => {
    mocks.products.push({ _id: 'd2222222222222222222222d', sku: 'SKU-3', nome: 'Filtro', precos: basePrices(30), ativo: false })
    const rows = [
      row(),
      row({ sku: 'NAO-EXISTE' }),
      row({ sku: 'SKU-2', tipo_de_desconto: 'Preço promocional', desconto: '60' }),
      row({ sku: 'SKU-3' }),
    ]
    const { data: preview } = await (await validateRoute(req(rows), params)).json()
    expect(statuses(preview)).toEqual(['nova', 'erro', 'erro', 'erro'])
    expect(preview.rows[1].motivo).toContain('Produto não cadastrado: NAO-EXISTE')
    expect(preview.rows[2].motivo).toContain('preço promocional')
    expect(preview.rows[2].motivo).not.toContain('Oferta recusada')
    expect(preview.rows[3].motivo).toBe('Produto inativo: SKU-3')

    const { data } = await (await importRoute(req(rows), params)).json()
    expect(data).toMatchObject({ criadas: 1, atualizadas: 0, recusadas: 3 })
    const itens = mocks.bulk.mock.calls[0]![0][0].updateOne.update.$set.itens
    expect(itens).toHaveLength(1)
    expect(String(itens[0].productId)).toBe(PNEU)
    expect(itens[0]).not.toHaveProperty('sku')
  })

  it('oferta com todas as linhas inválidas não é gravada', async () => {
    const { data } = await (await importRoute(req([row({ sku: 'NAO-EXISTE' }), row({ sku: 'OUTRO' })]), params)).json()
    expect(data).toMatchObject({ criadas: 0, atualizadas: 0, recusadas: 2 })
    expect(data.erros.map((e: { motivo: string }) => e.motivo)).toEqual([expect.stringContaining('NAO-EXISTE'), expect.stringContaining('OUTRO')])
    expect(mocks.bulk).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('oferta divulgada por campanha em andamento recusa a oferta inteira', async () => {
    mocks.existing = [storedOffer()]
    mocks.campaigns = [{ codigo: 'CP-7', offerId: 'f0000000000000000000000f' }]
    const { data } = await (await validateRoute(req([row({ desconto: '15' }), row({ sku: 'NAO-EXISTE' })]), params)).json()
    expect(statuses(data)).toEqual(['erro', 'erro'])
    expect(data.rows[0].motivo).toContain('Oferta recusada: oferta divulgada pela campanha CP-7')
    expect(data.rows[1].motivo).toContain('CP-7')
  })

  it('reimportar a mesma planilha: igual ao gravado é "Sem alteração", produto que entra é "Nova", desconto alterado é "Atualização"', async () => {
    mocks.existing = [storedOffer()]
    const same = await (await validateRoute(req([row()]), params)).json()
    expect(statuses(same.data)).toEqual(['sem_alteracao'])
    expect(same.data.totais).toMatchObject({ nova: 0, atualizacao: 0, sem_alteracao: 1 })

    const more = await (await validateRoute(req([row(), row({ sku: 'SKU-2', desconto: '5' })]), params)).json()
    expect(statuses(more.data)).toEqual(['sem_alteracao', 'nova'])

    const changed = await (await validateRoute(req([row({ desconto: '12' })]), params)).json()
    expect(statuses(changed.data)).toEqual(['atualizacao'])
  })

  it('mudar os dados da oferta (vigência) faz todas as linhas dela virarem "Atualização"', async () => {
    mocks.existing = [storedOffer()]
    const { data } = await (await validateRoute(req([row({ vigencia_fim: '15/11/2026' }), row({ sku: 'SKU-2', desconto: '5', vigencia_fim: '15/11/2026' })]), params)).json()
    expect(statuses(data)).toEqual(['atualizacao', 'nova'])
  })

  it('produto que sai da oferta aparece como aviso e conta como mudança', async () => {
    mocks.existing = [storedOffer({ itens: [{ _id: ITEM, productId: PNEU, desconto: { tipo: 'percentual', valor: 10 } }, { _id: 'e1111111111111111111111e', productId: OLEO, desconto: { tipo: 'percentual', valor: 5 } }] })]
    const { data } = await (await validateRoute(req([row()]), params)).json()
    expect(data.rows[0]).toMatchObject({ status: 'atualizacao', aviso: 'Sai da oferta: SKU-2 · Óleo' })
  })

  it('confirmar reimportação com linha "Sem alteração" mantém o produto e o id do item; oferta sem mudança não é regravada', async () => {
    mocks.existing = [storedOffer()]
    const { data } = await (await importRoute(req([row(), row({ sku: 'SKU-2', desconto: '5' })]), params)).json()
    expect(data).toMatchObject({ criadas: 1, atualizadas: 0, recusadas: 0 })
    const itens = mocks.bulk.mock.calls[0]![0][0].updateOne.update.$set.itens
    expect(itens.map((item: { productId: unknown }) => String(item.productId))).toEqual([PNEU, OLEO])
    expect(String(itens[0]._id)).toBe(ITEM)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ depois: expect.objectContaining({ semAlteracao: 1 }) }))

    mocks.bulk.mockClear()
    const unchanged = await (await importRoute(req([row()]), params)).json()
    expect(unchanged.data).toMatchObject({ criadas: 0, atualizadas: 0, recusadas: 0 })
    expect(mocks.bulk).not.toHaveBeenCalled()
  })

  it('reimportar pelo código atualiza sem duplicar e preserva o id do item do mesmo produto', async () => {
    mocks.existing = [{ _id: 'f0000000000000000000000f', codigo: 'OF-10', itens: [{ _id: ITEM, productId: PNEU, desconto: { tipo: 'percentual', valor: 5 } }] }]
    const res = await importRoute(req([row(), row({ sku: 'SKU-2', tipo_de_desconto: 'Preço promocional', desconto: '39,90' })]), params)
    const { data } = await res.json()
    // PNEU já estava (dados da oferta mudaram → atualização); SKU-2 entra agora (nova).
    expect(data).toMatchObject({ criadas: 1, atualizadas: 1, recusadas: 0 })
    const ops = mocks.bulk.mock.calls[0]![0]
    expect(ops).toHaveLength(1)
    expect(ops[0].updateOne.filter).toMatchObject({ codigo: 'OF-10' })
    expect(String(ops[0].updateOne.filter.companyId)).toBe(IDS.companyA)
    const itens = ops[0].updateOne.update.$set.itens
    expect(String(itens[0]._id)).toBe(ITEM)
    expect(itens[1].desconto).toEqual({ tipo: 'preco_fixo', valor: 39.9 })
    expect(ops[0].updateOne.update.$set.vigencia.inicio.toISOString()).toBe('2026-10-01T03:00:00.000Z')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'IMPORTAR', entidade: 'ImportacaoOfertas' }))
  })

  it('"Vigência fim" vazia = indeterminada; preenchida e ilegível = erro', async () => {
    const res = await importRoute(req([row({ vigencia_fim: null }), row({ codigo_oferta: 'OF-11', sku: 'SKU-2', vigencia_fim: '99/99/2026' })]), params)
    expect((await res.json()).data).toMatchObject({ criadas: 1, recusadas: 1 })
    expect(mocks.bulk.mock.calls[0]![0][0].updateOne.update.$set.vigencia.fim).toBeNull()
  })

  it('sobreposição com oferta ativa recusa a oferta inteira com o motivo', async () => {
    mocks.overlaps = [{ _id: 'f9999999999999999999999f', codigo: 'OF-9', nome: 'Antiga', itens: [{ productId: PNEU }] }]
    const { data } = await (await validateRoute(req([row()]), params)).json()
    expect(data.rows[0]).toMatchObject({ status: 'erro' })
    expect(data.rows[0].motivo).toContain('OF-9')
  })

  describe('preço por UF e parcelado (#267)', () => {
    const pneuPrecos = [
      { uf: '*', vigenteDesde: new Date(0), valores: { a_vista: 1500, '6x': 270 }, importacaoId: null },
      { uf: 'PR', vigenteDesde: new Date(0), valores: { a_vista: 1600, '6x': 280 }, importacaoId: null },
    ]
    beforeEach(() => {
      mocks.products = [{ _id: PNEU, sku: 'SKU-1', nome: 'Pneu', precos: pneuPrecos, ativo: true }]
      mocks.conditions = [{ chave: '6x', rotulo: '6X' }]
    })

    it('uma linha por SKU e UF vira as linhas de preço do produto; a coluna da condição grava o valor dela', async () => {
      const rows = [
        row({ uf: 'PR', tipo_de_desconto: 'Preço promocional', desconto: '1420', '6x': '255' }),
        row({ uf: 'SC', tipo_de_desconto: 'Preço promocional', desconto: '1335' }),
        row({ uf: 'TODAS', tipo_de_desconto: '', desconto: '', '6x': '260' }),
      ]
      const { data: preview } = await (await validateRoute(req(rows), params)).json()
      expect(statuses(preview)).toEqual(['nova', 'nova', 'nova'])
      await importRoute(req(rows), params)
      const itens = mocks.bulk.mock.calls[0]![0][0].updateOne.update.$set.itens
      expect(itens).toHaveLength(1)
      expect(itens[0].linhas).toEqual([
        { uf: '*', desconto: null, condicoes: { '6x': 260 } },
        { uf: 'PR', desconto: { tipo: 'preco_fixo', valor: 1420 }, condicoes: { '6x': 255 } },
        { uf: 'SC', desconto: { tipo: 'preco_fixo', valor: 1335 }, condicoes: {} },
      ])
      expect(itens[0].desconto).toBeNull()
    })

    it('erro de uma UF derruba só a linha dela: UF sem filial, valor acima da tabela da UF e UF ilegível', async () => {
      const rows = [
        row({ uf: 'PR', tipo_de_desconto: 'Preço promocional', desconto: '1580' }),
        row({ uf: 'SP', tipo_de_desconto: '%', desconto: '5' }),
        row({ uf: 'SC', tipo_de_desconto: '', desconto: '', '6x': '271' }),
        row({ uf: 'Paraná' }),
      ]
      const { data } = await (await validateRoute(req(rows), params)).json()
      // 1.580 cabe na tabela do PR (1.600), mesmo acima da de Todas as UFs (1.500).
      expect(statuses(data)).toEqual(['nova', 'erro', 'erro', 'erro'])
      expect(data.rows[1].motivo).toBe('A oferta não tem filial nesta UF')
      expect(data.rows[2].motivo.replace(/ /g, ' ')).toBe('6X: o valor (R$ 271,00) é maior que o da tabela em SC (R$ 270,00)')
      expect(data.rows[3].motivo).toContain('UF inválida')
    })

    it('reimportar: UF igual à gravada é "Sem alteração"; UF que sai aparece no aviso', async () => {
      mocks.existing = [storedOffer({ itens: [{ _id: ITEM, productId: PNEU, desconto: null, linhas: [{ uf: 'PR', desconto: { tipo: 'preco_fixo', valor: 1420 }, condicoes: {} }, { uf: 'SC', desconto: { tipo: 'percentual', valor: 5 }, condicoes: {} }] }] })]
      const igual = await (await validateRoute(req([row({ uf: 'PR', tipo_de_desconto: 'Preço promocional', desconto: '1420' }), row({ uf: 'SC', desconto: '5' })]), params)).json()
      expect(statuses(igual.data)).toEqual(['sem_alteracao', 'sem_alteracao'])
      const semSc = await (await validateRoute(req([row({ uf: 'PR', tipo_de_desconto: 'Preço promocional', desconto: '1420' })]), params)).json()
      expect(statuses(semSc.data)).toEqual(['atualizacao'])
      expect(semSc.data.rows[0].aviso).toBe('Sai da oferta: SKU-1 em SC')
    })

    it('linha sem desconto e sem condição é erro; o modelo traz a coluna UF, as condições e as instruções', async () => {
      const { data } = await (await validateRoute(req([row({ tipo_de_desconto: '', desconto: '' })]), params)).json()
      expect(data.rows[0].motivo).toBe('Informe o desconto do à vista ou o valor de alguma condição')
      const workbook = XLSX.read(await offerImportTemplate(IDS.companyA), { type: 'array' })
      expect(workbook.SheetNames).toEqual(['Ofertas', 'Instruções'])
      const [header] = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets.Ofertas!, { header: 1 })
      expect(header!.slice(-5)).toEqual(['SKU', 'UF', 'Tipo de desconto', 'Desconto', '6X'])
    })
  })

  it('sem offers.import → 403', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const res = await importRoute(req([row()]), params)
    expect(res.status).toBe(403)
    expect(mocks.bulk).not.toHaveBeenCalled()
  })
})

describe('carga de produtos por planilha', () => {
  const product = (over: Record<string, unknown> = {}) => ({ sku: 'sku-9', nome: 'Filtro', preco: '1.234,50', unidade: '', ativo: '', ...over })

  it('prévia: nova/atualização pelo SKU e erros por linha', async () => {
    const res = await validateProductsRoute(req([product(), product({ sku: 'SKU-1', ativo: 'Não' }), product({ sku: 'SKU-9' }), product({ sku: 'A B' }), product({ sku: 'X', preco: 'abc' })]), params)
    const { data } = await res.json()
    expect(data.rows.map((r: { status: string }) => r.status)).toEqual(['nova', 'atualizacao', 'erro', 'erro', 'erro'])
    expect(data.rows[0].dados).toMatchObject({ sku: 'SKU-9', preco: 1234.5, unidade: 'un', ativo: true })
    expect(data.rows[1].dados.ativo).toBe(false)
    expect(data.rows[2].motivo).toBe('SKU repetido na planilha')
    expect(data.rows[3].motivo).toContain('espaços')
    expect(data.rows[4].motivo).toBe('Preço inválido')
  })

  it('grava só as válidas pelo motor, audita e avisa em tempo real; exige products.import', async () => {
    const res = await importProductsRoute(req([product(), product({ sku: '', nome: '' })]), params)
    expect((await res.json()).data).toMatchObject({ criadas: 1, recusadas: 1 })
    expect(mocks.productBulk.mock.calls[0]![0]).toHaveLength(1)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ImportacaoProdutos', acao: 'IMPORTAR' }))
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'products-updated', { origem: 'planilha' })
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    expect((await importProductsRoute(req([product()]), params)).status).toBe(403)
  })
})
