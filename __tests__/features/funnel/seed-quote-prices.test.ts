import { describe, expect, it } from 'vitest'
import { seedPriceRows } from '@/features/funnel/utils/seed-quote-prices'
import { resolvePrice } from '@/features/products/pricing'

const DESDE = new Date('2026-10-01T00:00:00Z')
const NOW = new Date('2026-10-16T12:00:00Z')

describe('produtos de teste das cotações: preços por UF (ADR 0004)', () => {
  it('regressão: grava `precos` (Todas as UFs), não o `preco` antigo, e o preço resolve em qualquer UF', () => {
    const rows = seedPriceRows({ preco: 189.9 }, 'PR', DESDE)
    expect(rows).toEqual([{ uf: '*', vigenteDesde: DESDE, valores: { a_vista: 189.9 } }])
    expect(resolvePrice(rows, { uf: 'PR', data: NOW })).toBe(189.9)
    expect(resolvePrice(rows, { data: NOW })).toBe(189.9)
  })

  it('preço próprio na UF da filial de teste vale nela; nas demais, o de Todas as UFs', () => {
    const rows = seedPriceRows({ preco: 450, precoUf: 430 }, 'PR', DESDE)
    expect(resolvePrice(rows, { uf: 'PR', data: NOW })).toBe(430)
    expect(resolvePrice(rows, { uf: 'SC', data: NOW })).toBe(450)
  })

  it('produto só com preço em outra UF fica sem preço na UF da filial (cotação recusa)', () => {
    const rows = seedPriceRows({ preco: 210, semPrecoNaUf: true }, 'PR', DESDE)
    expect(resolvePrice(rows, { uf: 'PR', data: NOW })).toBeNull()
    expect(resolvePrice(rows, { uf: 'SP', data: NOW })).toBe(210)
    expect(seedPriceRows({ preco: 210, semPrecoNaUf: true }, 'SP', DESDE)[0]?.uf).toBe('MG')
  })
})
