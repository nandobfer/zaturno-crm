import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  conditions: [] as Array<Record<string, unknown>>,
  products: [] as Array<Record<string, unknown>>,
  offers: [] as Array<Record<string, unknown>>,
}))

const chain = (value: unknown) => {
  const query = { sort: () => query, select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db/models/PaymentCondition', () => ({ PaymentCondition: { find: () => chain(mocks.conditions) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain(mocks.products) } }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: () => chain(mocks.offers) } }))

import { quoteConditionTexts } from '@/features/funnel/services/quote-conditions'

/** Parcelado de cada item no PDF da cotação e na proposta (#267): oferta da UF da venda ou a tabela. */

const COMPANY = '0000000000000000000000c1'
const PNEU = 'd0000000000000000000000d'
const FILTRO = 'd1111111111111111111111d'
const OFFER = 'f0000000000000000000000f'
const OFFER_ITEM = 'e0000000000000000000000e'
const desde = new Date('2026-11-01T03:00:00.000Z')
const agora = new Date('2026-11-10T15:00:00.000Z')
const text = (value: string | undefined) => value?.replace(/ /g, ' ')
const quoteItem = (over: Record<string, unknown>) => ({ _id: 'q1', descricao: 'Item', unidade: 'un', quantidade: 1, precoUnitario: 1, subtotal: 1, ...over }) as never

beforeEach(() => {
  mocks.conditions = [
    { chave: '2x', rotulo: '2X', parcelas: 2, valorInformado: 'parcela' },
    { chave: '6x', rotulo: '6X', parcelas: 6, valorInformado: 'total' },
  ]
  mocks.products = [
    { _id: PNEU, precos: [{ uf: '*', vigenteDesde: desde, valores: { a_vista: 1500, '2x': 760, '6x': 1620 } }, { uf: 'RS', vigenteDesde: desde, valores: { a_vista: 1555, '2x': 790, '6x': 1638 } }] },
    { _id: FILTRO, precos: [{ uf: '*', vigenteDesde: desde, valores: { a_vista: 100 } }] },
  ]
  mocks.offers = [{ _id: OFFER, itens: [{ _id: OFFER_ITEM, productId: PNEU, desconto: null, linhas: [{ uf: 'RS', desconto: { tipo: 'preco_fixo', valor: 1415 }, condicoes: { '6x': 1524 } }] }] }]
})

describe('parcelado de cada item da cotação', () => {
  it('oferta do item na UF da venda: a parcela dela; condição em branco: a da tabela da UF', async () => {
    const texts = await quoteConditionTexts(COMPANY, [quoteItem({ _id: 'q1', productId: PNEU, offerId: OFFER, offerItemId: OFFER_ITEM })], 'RS', agora)
    // 2X da tabela do RS (parcela 790); 6X da oferta: total 1.524 = 6x de 254.
    expect(text(texts.get('q1'))).toBe('2x de R$ 790,00 · 6x de R$ 254,00')
  })

  it('sem oferta (ou fora da UF da linha): a tabela da UF; produto sem nenhuma condição fica de fora', async () => {
    const texts = await quoteConditionTexts(COMPANY, [quoteItem({ _id: 'q1', productId: PNEU, offerId: OFFER, offerItemId: OFFER_ITEM }), quoteItem({ _id: 'q2', productId: FILTRO })], 'SC', agora)
    expect(text(texts.get('q1'))).toBe('2x de R$ 760,00 · 6x de R$ 270,00')
    expect(texts.has('q2')).toBe(false)
  })

  it('empresa sem condições além do à vista: nada a mostrar', async () => {
    mocks.conditions = []
    expect((await quoteConditionTexts(COMPANY, [quoteItem({ productId: PNEU })], 'RS', agora)).size).toBe(0)
  })
})
