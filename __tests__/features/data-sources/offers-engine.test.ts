import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  branches: vi.fn(),
  offers: vi.fn(),
  overlaps: vi.fn(),
  locked: vi.fn(),
  products: vi.fn(),
  bulk: vi.fn(),
  productBulk: vi.fn(),
  markSuccess: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))
const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(mocks.branches()) } }))
vi.mock('@/lib/db/models/Offer', () => ({
  // Com `itens.productId` no filtro é a busca de sobreposição; sem, as ofertas pelo código.
  Offer: { find: (filter: Record<string, unknown>) => chain('itens.productId' in filter ? mocks.overlaps(filter) : mocks.offers(filter)), bulkWrite: mocks.bulk },
}))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { find: () => chain(mocks.locked()) } }))
vi.mock('@/lib/db/models/PaymentCondition', () => ({ PaymentCondition: { find: () => chain([{ chave: '2x', rotulo: '2X' }]) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(mocks.products()), bulkWrite: mocks.productBulk } }))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ markSyncSuccess: mocks.markSuccess }))
vi.mock('@/features/products/services/catalog-events', () => ({ publishCatalogEvent: mocks.publish }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/features/products/services/payment-condition-service', () => ({
  listPaymentConditions: async () => [
    { chave: 'a_vista', arquivado: false },
    { chave: '2x', arquivado: false },
    { chave: '7x', arquivado: true },
  ],
}))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({
  getActiveCustomFields: async () => [{ chave: 'marca', rotulo: 'Marca', tipo: 'texto', opcoes: [], obrigatorio: false }],
}))

import { applyExternalOffers } from '@/features/data-sources/engine/offers'
import { applyExternalProducts } from '@/features/data-sources/engine/products'
import { basePrices } from '../../helpers/product-prices'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const API = { id: 'ffffffffffffffffffffff02', conector: 'api' as const, nome: 'API de entrada' }
const CASCAVEL = '111111111111111111111111'
const ITEM_ID = '999999999999999999999999'
const OFFER_ID = 'f0000000000000000000000f'
const PNEU = 'd0000000000000000000000d'
const OLEO = 'd1111111111111111111111d'
const now = new Date('2026-10-01T10:00:00Z')
const offer = (over: Record<string, unknown> = {}) => ({
  codigo: 'OF-1',
  nome: 'Mês do Caminhoneiro',
  vigencia: { inicio: '2026-10-01', fim: '2026-10-31' },
  itens: [{ sku: '443664', desconto: { tipo: 'percentual', valor: 8 } }],
  ...over,
})
type Op = { updateOne: { filter: Record<string, unknown>; update: { $set: Record<string, unknown> } } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.branches.mockReturnValue([{ _id: CASCAVEL, codigo: 'CASCAVEL' }])
  mocks.offers.mockReturnValue([])
  mocks.overlaps.mockReturnValue([])
  mocks.locked.mockReturnValue([])
  mocks.products.mockReturnValue([
    { _id: PNEU, sku: '443664', nome: 'Pneu', precos: basePrices(2499.9), ativo: true },
    { _id: OLEO, sku: 'OLEO-1', nome: 'Óleo', precos: basePrices(50), ativo: false },
  ])
  mocks.bulk.mockResolvedValue({})
  mocks.productBulk.mockResolvedValue({})
})

describe('motor de ofertas', () => {
  it('grava pelo código; produtos pelo SKU; filial pelo código do CRM; item do mesmo produto mantém a identidade', async () => {
    mocks.offers.mockReturnValue([{ _id: OFFER_ID, codigo: 'OF-1', itens: [{ _id: ITEM_ID, productId: PNEU }] }])
    const result = await applyExternalOffers({ companyId: COMPANY, source: API, now, items: [offer({ filiais: ['cascavel'] }), offer({ codigo: 'OF-2', filiais: [], ativa: false })] })
    const [first, second] = (mocks.bulk.mock.calls[0]![0] as Op[]).map((op) => op.updateOne)
    expect(first!.filter).toMatchObject({ codigo: 'OF-1' })
    expect((first!.update.$set.filiais as unknown[]).map(String)).toEqual([CASCAVEL])
    const itens = first!.update.$set.itens as Array<{ _id: unknown; productId: unknown; desconto: unknown }>
    expect(String(itens[0]!._id)).toBe(ITEM_ID)
    expect(String(itens[0]!.productId)).toBe(PNEU)
    expect(itens[0]!.desconto).toEqual({ tipo: 'percentual', valor: 8 })
    expect(second).toBeUndefined()
    expect(result).toMatchObject({ recebidos: 2, criados: 0, atualizados: 1 })
    expect(mocks.markSuccess).toHaveBeenCalledWith(API.id, 'ofertas', now)
    expect(mocks.publish).toHaveBeenCalledWith(COMPANY, 'offers-updated', { origem: 'fonte' })
  })

  it('ignora com o motivo: vigência invertida, filial inexistente, sem itens, código repetido, produto inexistente/inativo e desconto inválido', async () => {
    const result = await applyExternalOffers({
      companyId: COMPANY,
      source: API,
      now,
      items: [
        offer({ vigencia: { inicio: '2026-10-31', fim: '2026-10-01' } }),
        offer({ codigo: 'OF-3', filiais: ['NAOEXISTE'] }),
        offer({ codigo: 'OF-4', itens: [] }),
        offer({ codigo: 'OF-5' }),
        offer({ codigo: 'OF-5' }),
        offer({ codigo: 'OF-6', itens: [{ sku: 'nao-existe', desconto: { tipo: 'valor', valor: 1 } }] }),
        offer({ codigo: 'OF-7', itens: [{ sku: 'oleo-1', desconto: { tipo: 'valor', valor: 1 } }] }),
        offer({ codigo: 'OF-8', vigencia: { inicio: '2026-12-01', fim: '2026-12-31' }, itens: [{ sku: '443664', desconto: { tipo: 'valor', valor: 9999 } }] }),
      ],
    })
    expect(result.detalhes.map((item) => [item.indice, item.motivo])).toEqual([
      [0, 'vigência: o início é depois do fim'],
      [1, 'filial inexistente ou inativa: NAOEXISTE'],
      [2, 'dados inválidos'],
      [4, 'código repetido no lote'],
      [5, 'produto inexistente: NAO-EXISTE'],
      [6, 'produto inativo: OLEO-1'],
      [7, '443664: O desconto é maior que o preço do produto'],
    ])
    expect(result).toMatchObject({ criados: 1, atualizados: 0 })
  })

  it('sobreposição: com oferta ativa do banco ou com outra do mesmo lote, a segunda é ignorada', async () => {
    mocks.overlaps.mockReturnValueOnce([{ _id: 'o9', codigo: 'OF-9', nome: 'Antiga', itens: [{ productId: PNEU }] }]).mockReturnValue([])
    const result = await applyExternalOffers({ companyId: COMPANY, source: API, now, items: [offer({ codigo: 'OF-1' }), offer({ codigo: 'OF-2' }), offer({ codigo: 'OF-3' })] })
    expect(result.detalhes.map((item) => item.indice)).toEqual([0, 2])
    expect(result.detalhes[0]!.motivo).toContain('443664 já está na oferta ativa "Antiga" (OF-9)')
    expect(result.detalhes[1]!.motivo).toContain('mesmo produto em outra oferta ativa do lote')
    expect(result.criados).toBe(1)
  })

  it('API: vigencia.fim omitido = indeterminada (fim nulo), e ela cruza com qualquer oferta posterior do lote', async () => {
    const result = await applyExternalOffers({
      companyId: COMPANY,
      source: API,
      now,
      items: [offer({ vigencia: { inicio: '2026-10-01' } }), offer({ codigo: 'OF-2', vigencia: { inicio: '2030-01-01', fim: '2030-01-31' } })],
    })
    const [first] = (mocks.bulk.mock.calls[0]![0] as Op[]).map((op) => op.updateOne)
    expect((first!.update.$set.vigencia as { fim: unknown }).fim).toBeNull()
    expect(result.detalhes.map((item) => item.indice)).toEqual([1])
  })

  it('oferta divulgada por campanha em andamento não muda pela fonte', async () => {
    mocks.offers.mockReturnValue([{ _id: OFFER_ID, codigo: 'OF-1', itens: [] }])
    mocks.locked.mockReturnValue([{ codigo: 'CMP-0002', offerId: OFFER_ID }])
    const result = await applyExternalOffers({ companyId: COMPANY, source: API, now, items: [offer()] })
    expect(result.detalhes[0]!.motivo).toContain('CMP-0002')
    expect(mocks.bulk).not.toHaveBeenCalled()
  })
})

describe('motor de produtos', () => {
  it('grava pelo SKU em maiúsculas, padrão un/ativo e ignora inválidos e repetidos', async () => {
    mocks.products.mockReturnValue([{ sku: 'SKU-1' }])
    const result = await applyExternalProducts({
      companyId: COMPANY,
      source: API,
      now,
      items: [{ sku: 'sku-1', nome: 'Pneu', preco: 10 }, { sku: 'SKU-2', nome: 'Óleo', preco: 5, ativo: false }, { sku: 'SKU-2', nome: 'Óleo', preco: 5 }, { sku: 'X Y', nome: 'Com espaço', preco: 1 }, { sku: 'SKU-3', nome: 'Sem preço' }],
    })
    const ops = (mocks.productBulk.mock.calls[0]![0] as Op[]).map((op) => op.updateOne)
    expect(ops.map((op) => op.filter.sku)).toEqual(['SKU-1', 'SKU-2'])
    expect(ops[0]!.update.$set).toMatchObject({
      unidade: 'un',
      ativo: true,
      precos: [expect.objectContaining({ uf: '*', valores: { a_vista: 10 } })],
      origem: { tipo: 'api', em: now },
    })
    expect(ops[1]!.update.$set).toMatchObject({ ativo: false })
    expect(result).toMatchObject({ recebidos: 5, criados: 1, atualizados: 1 })
    expect(result.detalhes.map((item) => item.motivo)).toEqual(['SKU repetido no lote', 'dados inválidos', 'dados inválidos'])
    expect(mocks.markSuccess).toHaveBeenCalledWith(API.id, 'produtos', now)
  })

  it('precos por UF: dia omitido ou passado = hoje, futuro agendado, campos gravados só quando mudam', async () => {
    mocks.products.mockReturnValue([{ sku: 'SKU-1', precos: basePrices(10), campos: { marca: 'Pirelli' } }])
    const result = await applyExternalProducts({
      companyId: COMPANY,
      source: API,
      now,
      items: [
        {
          sku: 'SKU-1',
          nome: 'Pneu',
          precos: [
            { uf: 'pr', vigenteDesde: '2026-09-01', valores: { a_vista: 12, '2x': 6.5 } },
            { uf: 'PR', vigenteDesde: '2026-11-01', valores: { a_vista: 13 } },
          ],
          campos: { marca: 'Pirelli' },
        },
      ],
    })
    const $set = (mocks.productBulk.mock.calls[0]![0] as Op[])[0]!.updateOne.update.$set
    const pr = ($set.precos as Array<{ uf: string; vigenteDesde: Date; valores: Record<string, number> }>).filter((entry) => entry.uf === 'PR')
    expect(pr.map((entry) => [entry.vigenteDesde.toISOString(), entry.valores])).toEqual([
      ['2026-10-01T03:00:00.000Z', { a_vista: 12, '2x': 6.5 }],
      ['2026-11-01T03:00:00.000Z', { a_vista: 13 }],
    ])
    expect(Object.keys($set).some((key) => key.startsWith('campos.'))).toBe(false)
    expect(result).toMatchObject({ criados: 0, atualizados: 1, detalhes: [] })
  })

  it('recusa condição arquivada, UF repetida no dia, produto novo sem Todas as UFs e campo desconhecido', async () => {
    mocks.products.mockReturnValue([{ sku: 'VELHO', precos: basePrices(10) }])
    const result = await applyExternalProducts({
      companyId: COMPANY,
      source: API,
      now,
      items: [
        { sku: 'VELHO', nome: 'Pneu', precos: [{ uf: 'PR', valores: { a_vista: 10, '7x': 2 } }] },
        { sku: 'VELHO2', nome: 'Pneu', preco: 1, precos: [{ uf: 'SC', valores: { a_vista: 10 } }, { uf: 'SC', vigenteDesde: '2026-01-01', valores: { a_vista: 11 } }] },
        { sku: 'NOVO', nome: 'Pneu novo', precos: [{ uf: 'PR', valores: { a_vista: 10 } }] },
        { sku: 'NOVO2', nome: 'Pneu novo', precos: [{ uf: '*', valores: { a_vista: 10 } }], campos: { cor: 'preto' } },
        { sku: 'NOVO3', nome: 'Pneu novo', precos: [{ uf: '*', valores: { a_vista: 10 } }, { uf: 'RS', valores: { a_vista: 11 } }], campos: { marca: 'Pirelli' } },
        { sku: 'SEM-BASE', nome: 'Pneu', precos: [{ uf: 'PR', valores: { '2x': 5 } }] },
      ],
    })
    expect(result.detalhes.map((item) => [item.codigo, item.motivo])).toEqual([
      ['VELHO', 'condição de pagamento inexistente ou arquivada: 7x'],
      ['VELHO2', 'preço de SC repetido no dia 2026-10-01'],
      ['NOVO', 'produto novo sem o preço de Todas as UFs a partir de hoje'],
      ['NOVO2', 'Campo desconhecido: cor'],
      ['SEM-BASE', 'dados inválidos'],
    ])
    const op = (mocks.productBulk.mock.calls[0]![0] as Op[])[0]!.updateOne
    expect(op.filter.sku).toBe('NOVO3')
    expect(op.update.$set['campos.marca']).toBe('Pirelli')
    expect(result).toMatchObject({ criados: 1, atualizados: 0 })
  })

  it('critério 5 (ZC-35): produto ativo com preço 0 é grátis e gravado; sem à vista de Todas as UFs é recusado; 0 na parcela do ativo é recusado (#54)', async () => {
    mocks.products.mockReturnValue([
      { sku: 'ZERADO', precos: basePrices(0) },
      { sku: 'SEM-PRECO', precos: [] },
    ])
    const result = await applyExternalProducts({
      companyId: COMPANY,
      source: API,
      now,
      items: [
        { sku: 'QA-0001', nome: 'Produto QA', preco: 0 },
        { sku: 'QA-0002', nome: 'Produto QA', preco: 10, precos: [{ uf: 'PR', valores: { a_vista: 12, '2x': 0 } }] },
        { sku: 'ZERADO', nome: 'Já salvo com 0', precos: [{ uf: 'PR', valores: { a_vista: 12 } }] },
        { sku: 'RASCUNHO', nome: 'Inativo', preco: 0, precos: [{ uf: '*', valores: { a_vista: 0, '2x': 0 } }], ativo: false },
        { sku: 'VAZIO', nome: 'Sem parcelado', preco: 10, precos: [{ uf: 'PR', valores: { a_vista: 12, '2x': null } }] },
        { sku: 'SEM-PRECO', nome: 'Só PR', precos: [{ uf: 'PR', valores: { a_vista: 12 } }] },
      ],
    })
    expect(result.detalhes.map((item) => [item.codigo, item.motivo])).toEqual([
      ['QA-0002', 'Informe um preço maior que R$ 0,00 ou deixe vazio (PR, 2x)'],
      ['SEM-PRECO', 'Informe o preço do produto ativo (R$ 0,00 = grátis)'],
    ])
    const ops = (mocks.productBulk.mock.calls[0]![0] as Op[]).map((op) => op.updateOne)
    expect(ops.map((op) => op.filter.sku)).toEqual(['QA-0001', 'ZERADO', 'RASCUNHO', 'VAZIO'])
    expect(ops[0]!.update.$set.precos).toEqual([expect.objectContaining({ uf: '*', valores: { a_vista: 0 } })])
    expect(ops[2]!.update.$set.precos).toEqual([expect.objectContaining({ uf: '*', valores: { a_vista: 0 } })])
    expect((ops[3]!.update.$set.precos as Array<{ uf: string; valores: unknown }>).find((entry) => entry.uf === 'PR')!.valores).toEqual({ a_vista: 12 })
  })
})

describe('motor de ofertas: preço final R$ 0,00 = brinde (ZC-35)', () => {
  it.each([
    ['100%', { tipo: 'percentual', valor: 100 }],
    ['desconto em R$ igual ao preço', { tipo: 'valor', valor: 2499.9 }],
    ['preço promocional 0', { tipo: 'preco_fixo', valor: 0 }],
  ])('%s é gravado', async (_, desconto) => {
    const result = await applyExternalOffers({ companyId: COMPANY, source: API, now, items: [offer({ codigo: 'OF-1', itens: [{ sku: '443664', desconto }] })] })
    expect(result).toMatchObject({ criados: 1, detalhes: [] })
    expect(mocks.bulk).toHaveBeenCalledTimes(1)
  })

  it('desconto maior que o preço continua recusado', async () => {
    const result = await applyExternalOffers({ companyId: COMPANY, source: API, now, items: [offer({ codigo: 'OF-1', itens: [{ sku: '443664', desconto: { tipo: 'valor', valor: 2500 } }] })] })
    expect(result.detalhes.map((item) => item.motivo)).toEqual(['443664: O desconto é maior que o preço do produto'])
    expect(mocks.bulk).not.toHaveBeenCalled()
  })
})

describe('API de entrada: preço por UF e parcelado (#267)', () => {
  const precos = [
    { uf: '*', vigenteDesde: new Date(0), valores: { a_vista: 1500, '2x': 760 }, importacaoId: null },
    { uf: 'PR', vigenteDesde: new Date(0), valores: { a_vista: 1600, '2x': 810 }, importacaoId: null },
  ]
  beforeEach(() => {
    mocks.branches.mockReturnValue([{ _id: CASCAVEL, codigo: 'CASCAVEL', nome: 'Cascavel', uf: 'PR', ativa: true }])
    mocks.products.mockReturnValue([{ _id: PNEU, sku: '443664', nome: 'Pneu', precos, ativo: true }])
  })

  it('grava as linhas enviadas; desconto no item continua valendo como a linha de Todas as UFs', async () => {
    const result = await applyExternalOffers({
      companyId: COMPANY,
      source: API,
      now,
      items: [offer({ itens: [{ sku: '443664', linhas: [{ uf: 'PR', desconto: { tipo: 'preco_fixo', valor: 1580 }, condicoes: { '2x': 800 } }] }] }), offer({ codigo: 'OF-2', filiais: ['CASCAVEL'], vigencia: { inicio: '2026-11-01', fim: '2026-11-30' }, itens: [{ sku: '443664', desconto: { tipo: 'percentual', valor: 8 } }] })],
    })
    expect(result).toMatchObject({ criados: 2, ignorados: {} })
    const [first, second] = (mocks.bulk.mock.calls[0]![0] as Op[]).map((op) => (op.updateOne.update.$set.itens as Array<Record<string, unknown>>)[0]!)
    expect(first!.linhas).toEqual([{ uf: 'PR', desconto: { tipo: 'preco_fixo', valor: 1580 }, condicoes: { '2x': 800 } }])
    expect(second).toMatchObject({ desconto: { tipo: 'percentual', valor: 8 }, linhas: [{ uf: '*', desconto: { tipo: 'percentual', valor: 8 }, condicoes: {} }] })
  })

  it('a API recusa a oferta inteira pela primeira linha com problema, com o SKU e a UF', async () => {
    const result = await applyExternalOffers({
      companyId: COMPANY,
      source: API,
      now,
      items: [offer({ itens: [{ sku: '443664', linhas: [{ uf: '*', desconto: { tipo: 'percentual', valor: 5 } }, { uf: 'PR', condicoes: { '2x': 900 } }] }] }), offer({ codigo: 'OF-3', itens: [{ sku: '443664', linhas: [{ uf: 'PR', condicoes: { '9x': 10 } }] }] })],
    })
    expect(Object.keys(result.ignorados).map((motivo) => motivo.replace(/ /g, ' '))).toEqual([
      '443664: PR: 2X: o valor (R$ 900,00) é maior que o da tabela em PR (R$ 810,00)',
      '443664: PR: Condição de pagamento inexistente ou arquivada: 9x',
    ])
    expect(mocks.bulk).not.toHaveBeenCalled()
  })
})