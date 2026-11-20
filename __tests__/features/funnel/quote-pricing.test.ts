import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ offers: [] as unknown[] }))
const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: () => chain(mocks.offers) } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { find: () => chain([]) } }))

import { bestQuotableOffers, fullPriceOf, quotePriceOf } from '@/features/funnel/services/quote-pricing'
import type { IProduct } from '@/lib/db/models/Product'
import { basePrices } from '../../helpers/product-prices'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const PNEU = 'd0000000000000000000000d'
const ZERADO = 'd1111111111111111111111d'
const product = (id: string, preco: number) => ({ _id: id, sku: id.slice(0, 4), nome: 'Produto', precos: basePrices(preco), ativo: true }) as unknown as IProduct
const item = (productId: string, desconto: { tipo: string; valor: number }, id = `i-${productId}`) => ({ _id: id, productId, desconto })

beforeEach(() => {
  mocks.offers = []
})

describe('preço de cotação sem R$ 0,00 (#54)', () => {
  it('critério 7: produto ativo salvo com preço 0 não tem preço para cotar (não aparece para escolha)', () => {
    expect(fullPriceOf(product(ZERADO, 0))).toBeNull()
    expect(quotePriceOf(product(ZERADO, 0), new Map())).toBeNull()
    expect(fullPriceOf(product(PNEU, 100))).toBe(100)
  })

  it('oferta com preço final 0 fica de fora só para aquele produto; vale a outra oferta ou o preço de tabela', async () => {
    mocks.offers = [
      { _id: 'of-zera', nome: 'Zera', itens: [item(PNEU, { tipo: 'valor', valor: 100 }, 'a')] },
      { _id: 'of-boa', nome: 'Boa', itens: [item(PNEU, { tipo: 'percentual', valor: 10 }, 'b')] },
    ]
    const products = new Map([[PNEU, product(PNEU, 100)]])
    const best = await bestQuotableOffers(COMPANY, null, products)
    expect(best.get(PNEU)).toMatchObject({ nome: 'Boa', preco: 90 })

    mocks.offers = [{ _id: 'of-zera', nome: 'Zera', itens: [item(PNEU, { tipo: 'preco_fixo', valor: 0 }, 'a')] }]
    const onlyZero = await bestQuotableOffers(COMPANY, null, products)
    expect(onlyZero.has(PNEU)).toBe(false)
    expect(quotePriceOf(product(PNEU, 100), onlyZero)).toEqual({ preco: 100, precoTabela: 100, oferta: null })
  })
})

describe('oferta com preço por UF e parcelado na cotação (#267)', () => {
  const ufPrices = [
    { uf: '*', vigenteDesde: new Date(0), valores: { a_vista: 1500 }, importacaoId: null },
    { uf: 'PR', vigenteDesde: new Date(0), valores: { a_vista: 1600 }, importacaoId: null },
  ]
  const pneu = { _id: PNEU, sku: 'PNEU', nome: 'Pneu', precos: ufPrices, ativo: true } as unknown as IProduct
  const linhas = [
    { uf: 'PR', desconto: { tipo: 'preco_fixo', valor: 1420 }, condicoes: { '6x': 255 } },
    { uf: 'SC', desconto: null, condicoes: { '6x': 230 } },
  ]

  it('vale a linha da UF da venda; linha sem desconto = preço da tabela com as parcelas da oferta; sem linha = fora da oferta', async () => {
    mocks.offers = [{ _id: 'of-black', nome: 'Black', itens: [{ _id: 'i1', productId: PNEU, desconto: null, linhas }] }]
    const products = new Map([[PNEU, pneu]])
    expect((await bestQuotableOffers(COMPANY, null, products, 'PR')).get(PNEU)).toMatchObject({ preco: 1420, desconto: { tipo: 'preco_fixo', valor: 1420 }, condicoes: { '6x': 255 } })
    expect((await bestQuotableOffers(COMPANY, null, products, 'SC')).get(PNEU)).toMatchObject({ preco: 1500, desconto: { tipo: 'percentual', valor: 0 }, condicoes: { '6x': 230 } })
    expect((await bestQuotableOffers(COMPANY, null, products, 'RS')).has(PNEU)).toBe(false)
  })
})