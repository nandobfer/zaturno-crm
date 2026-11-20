import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clientFindOne: vi.fn(),
  branchFindOne: vi.fn(),
  activeProducts: vi.fn(),
  bestQuotableOffers: vi.fn(),
  listPaymentConditions: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: (...a: unknown[]) => chain(mocks.clientFindOne(...a)) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { findOne: (...a: unknown[]) => chain(mocks.branchFindOne(...a)) } }))
vi.mock('@/features/funnel/services/quote-pricing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/funnel/services/quote-pricing')>()),
  activeProducts: mocks.activeProducts,
  bestQuotableOffers: mocks.bestQuotableOffers,
}))
vi.mock('@/features/products/services/payment-condition-service', () => ({ listPaymentConditions: mocks.listPaymentConditions }))

import { createCommercePort } from '@/features/sales-agent/services/commerce-service'

const COMPANY = '0000000000000000000000c1'
const CLIENT = '0000000000000000000000d1' as never
const METEOR = { _id: 'p1', sku: 'MET-350', nome: 'Meteor 350', precos: [{ uf: '*', vigenteDesde: new Date(0), valores: { a_vista: 24990, cartao_3x: 8500 } }, { uf: 'PR', vigenteDesde: new Date(0), valores: { a_vista: 25990 } }] }
const FLEA = { _id: 'p2', nome: 'Flying Flea', precos: [] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clientFindOne.mockReturnValue({ filialId: 'b1' })
  mocks.branchFindOne.mockReturnValue({ uf: 'SP' })
  mocks.activeProducts.mockImplementation(async () => new Map([['p1', METEOR], ['p2', FLEA]]))
  mocks.bestQuotableOffers.mockResolvedValue(new Map())
  mocks.listPaymentConditions.mockResolvedValue([
    { chave: 'a_vista', rotulo: 'À vista', parcelas: 1, valorInformado: 'total', base: true, arquivado: false },
    { chave: 'cartao_3x', rotulo: 'Cartão 3x', parcelas: 3, valorInformado: 'parcela', base: false, arquivado: false },
  ])
})

describe('preços e prévia da cotação do agente (mesmas regras da cotação)', () => {
  it('preço vigente na UF da filial do cliente, com as condições de pagamento; produto sem preço volta sem valor', async () => {
    const prices = await createCommercePort(COMPANY, CLIENT).prices(['p1', 'p2'])
    expect(prices).toEqual([
      { productId: 'p1', nome: 'Meteor 350', preco: 24990, precoCheio: 24990, oferta: null, condicoes: [{ rotulo: 'Cartão 3x', parcelas: 3, parcela: 8500, total: 25500 }] },
      { productId: 'p2', nome: 'Flying Flea', preco: null, precoCheio: null, oferta: null, condicoes: [] },
    ])
    expect(mocks.bestQuotableOffers).toHaveBeenCalledWith(COMPANY, 'b1', expect.any(Map), 'SP')
  })

  it('UF com preço próprio e oferta cotável: vale a oferta sobre o preço da UF', async () => {
    mocks.branchFindOne.mockReturnValue({ uf: 'PR' })
    mocks.bestQuotableOffers.mockResolvedValue(new Map([['p1', { id: 'o1', itemId: 'i1', nome: 'Semana Royal', desconto: { tipo: 'valor', valor: 1000 }, condicoes: {}, preco: 24990 }]]))
    const [meteor] = await createCommercePort(COMPANY, CLIENT).prices(['p1'])
    expect(meteor).toMatchObject({ preco: 24990, precoCheio: 25990, oferta: 'Semana Royal' })
  })

  it('parcelado da oferta (linha da UF, #267): o valor dela no lugar do da tabela', async () => {
    mocks.bestQuotableOffers.mockResolvedValue(new Map([['p1', { id: 'o1', itemId: 'i1', nome: 'Black', desconto: { tipo: 'percentual', valor: 0 }, condicoes: { cartao_3x: 8000 }, preco: 24990 }]]))
    const [meteor] = await createCommercePort(COMPANY, CLIENT).prices(['p1'])
    expect(meteor!.condicoes).toEqual([{ rotulo: 'Cartão 3x', parcelas: 3, parcela: 8000, total: 24000 }])
  })

  it('contato sem cliente: preço de "Todas as UFs"', async () => {
    await createCommercePort(COMPANY, null).prices(['p1'])
    expect(mocks.clientFindOne).not.toHaveBeenCalled()
    expect(mocks.bestQuotableOffers).toHaveBeenCalledWith(COMPANY, null, expect.any(Map), '*')
  })

  it('prévia da cotação com total e economia; produto sem preço recusa a cotação', async () => {
    mocks.bestQuotableOffers.mockResolvedValue(new Map([['p1', { id: 'o1', itemId: 'i1', nome: 'Semana Royal', desconto: { tipo: 'valor', valor: 990 }, condicoes: {}, preco: 24000 }]]))
    const port = createCommercePort(COMPANY, CLIENT)
    expect(await port.previewQuote([{ productId: 'p1', quantidade: 2 }])).toEqual({
      ok: true,
      itens: [{ productId: 'p1', nome: 'Meteor 350', sku: 'MET-350', unidade: 'un', ofertaId: 'o1', quantidade: 2, precoUnitario: 24000, precoTabela: 24990, subtotal: 48000, oferta: 'Semana Royal' }],
      total: 48000,
      economia: 1980,
    })
    expect(await port.previewQuote([{ productId: 'p2', quantidade: 1 }])).toEqual({ ok: false, motivo: expect.stringContaining('Flying Flea não tem preço cadastrado') })
  })
})
