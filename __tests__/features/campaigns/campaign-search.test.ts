import { describe, expect, it } from 'vitest'
import { campaignSearchFilter } from '@/features/campaigns/utils/campaign-search'

type Cond = { $regex: string; $options: string }
type Filter = { $or: Array<{ nome?: Cond; codigo?: Cond }> }

/** Simula o `$or` do Mongo sobre uma campanha. */
function finds(busca: string, campaign: { nome: string; codigo: string }): boolean {
  const filter = campaignSearchFilter(busca) as Filter
  return filter.$or.some((cond) => {
    const [field, value] = Object.entries(cond)[0] as ['nome' | 'codigo', Cond]
    return new RegExp(value.$regex, value.$options).test(campaign[field])
  })
}

const pneus = { nome: 'pneus agricolas', codigo: 'CMP-0004' }
const pneus2026 = { nome: 'Pneus Agricolas - 2026', codigo: 'CMP-0010' }

describe('busca da lista de campanhas (#74)', () => {
  it('DEF-05: "agrícolas" encontra as campanhas sem acento', () => {
    expect(finds('agrícolas', pneus)).toBe(true)
    expect(finds('agrícolas', pneus2026)).toBe(true)
  })

  it('DEF-06: código parcial a partir de 2 caracteres, com ou sem prefixo', () => {
    for (const term of ['0004', '04', 'cmp-0004', 'CMP-0004']) expect(finds(term, pneus)).toBe(true)
  })

  it('com 1 caractere procura só no nome', () => {
    expect(finds('4', { nome: 'Promo', codigo: 'CMP-0004' })).toBe(false)
    expect(finds('4', { nome: 'Promo 4x4', codigo: 'CMP-0001' })).toBe(true)
  })

  it('sem termo não filtra; caracteres especiais não quebram a busca', () => {
    expect(campaignSearchFilter('')).toBeNull()
    expect(campaignSearchFilter('   ')).toBeNull()
    expect(finds('(promo', { nome: 'Pneus (promo)', codigo: 'CMP-0002' })).toBe(true)
  })
})
