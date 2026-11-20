import { describe, expect, it } from 'vitest'
import { basePrice, conditionTotal, priceSituation, resolvePrice, ufPriceSummary, withBasePrice, withPriceEntry, withPriceRow } from '@/features/products/pricing'
import { groupPricesByUf } from '@/features/products/utils/price-groups'

const day = (value: string) => new Date(`${value}T00:00:00.000-03:00`)
const row = (uf: string, desde: string, valores: Record<string, number>) => ({ uf, vigenteDesde: day(desde), valores, importacaoId: null })

const precos = [
  row('*', '2026-01-01', { a_vista: 100, '2x': 52 }),
  row('PR', '2026-09-01', { a_vista: 1595, '6x': 279 }),
  row('PR', '2026-10-01', { a_vista: 1610 }),
  row('PR', '2026-11-01', { a_vista: 1700 }),
  row('SC', '2026-11-01', { a_vista: 1455 }),
]

describe('resolvePrice (preço por UF com vigência)', () => {
  const em = (value: string) => ({ data: new Date(`${value}T12:00:00.000-03:00`) })

  it('vale a linha da UF com o início mais recente que já chegou; a futura fica agendada', () => {
    expect(resolvePrice(precos, { uf: 'PR', ...em('2026-10-14') })).toBe(1610)
    expect(resolvePrice(precos, { uf: 'PR', ...em('2026-11-01') })).toBe(1700)
    expect(resolvePrice(precos, { uf: 'PR', ...em('2026-09-15') })).toBe(1595)
  })

  it('UF sem preço vigente cai para "Todas as UFs"', () => {
    expect(resolvePrice(precos, { uf: 'SC', ...em('2026-10-14') })).toBe(100)
    expect(resolvePrice(precos, { uf: 'SC', ...em('2026-11-02') })).toBe(1455)
    expect(resolvePrice(precos, { uf: 'MT', ...em('2026-10-14') })).toBe(100)
  })

  it('condição sem valor na linha vigente = sem preço (não mistura linhas)', () => {
    expect(resolvePrice(precos, { uf: 'PR', condicao: '6x', ...em('2026-10-14') })).toBeNull()
    expect(resolvePrice(precos, { uf: 'PR', condicao: '6x', ...em('2026-09-15') })).toBe(279)
    expect(resolvePrice(precos, { condicao: '2x', ...em('2026-10-14') })).toBe(52)
  })

  it('sem nenhuma linha vigente = null; basePrice devolve 0', () => {
    expect(resolvePrice([row('*', '2027-01-01', { a_vista: 10 })], em('2026-10-14'))).toBeNull()
    expect(resolvePrice(undefined)).toBeNull()
    expect(basePrice([], new Date())).toBe(0)
  })
})

describe('withBasePrice (gravação do preço base pela tela, planilha e API)', () => {
  const now = new Date('2026-10-14T15:00:00.000-03:00')

  it('mesmo valor vigente não cria histórico', () => {
    const result = withBasePrice([row('*', '2026-01-01', { a_vista: 100 })], 100, now)
    expect(result).toHaveLength(1)
  })

  it('valor novo entra a partir de hoje (Brasília), mantendo as outras condições e o histórico', () => {
    const result = withBasePrice([row('*', '2026-01-01', { a_vista: 100, '2x': 52 })], 120, now)
    expect(result).toHaveLength(2)
    expect(result[1]).toMatchObject({ uf: '*', vigenteDesde: day('2026-10-14'), valores: { a_vista: 120, '2x': 52 } })
    expect(basePrice(result, now)).toBe(120)
    expect(resolvePrice(result, { data: day('2026-05-01') })).toBe(100)
  })

  it('segunda gravação no mesmo dia substitui a do dia', () => {
    const first = withBasePrice([row('*', '2026-01-01', { a_vista: 100 })], 120, now)
    const second = withBasePrice(first, 130, new Date('2026-10-14T18:00:00.000-03:00'))
    expect(second).toHaveLength(2)
    expect(basePrice(second, now)).toBe(130)
  })

  it('produto novo nasce com a linha "Todas as UFs"', () => {
    expect(withBasePrice([], 99.9, now)).toEqual([{ uf: '*', vigenteDesde: day('2026-10-14'), valores: { a_vista: 99.9 }, importacaoId: null }])
  })

  it('não mexe em linhas de UF nem em agendamentos', () => {
    const result = withBasePrice([row('*', '2026-01-01', { a_vista: 100 }), row('PR', '2026-11-01', { a_vista: 1700 })], 110, now)
    expect(result.filter((entry) => entry.uf === 'PR')).toHaveLength(1)
  })
})

describe('ufPriceSummary (preço da UF na lista)', () => {
  const now = new Date('2026-10-14T15:00:00.000-03:00')

  it('UF com preço próprio: o vigente e a próxima mudança da própria UF', () => {
    expect(ufPriceSummary(precos, 'PR', now)).toEqual({ uf: 'PR', valor: 1610, propria: true, proximo: { vigenteDesde: day('2026-11-01'), valor: 1700 } })
  })

  it('UF só com agendado: vale Todas as UFs hoje e o selo aponta o preço próprio que vem', () => {
    expect(ufPriceSummary(precos, 'SC', now)).toEqual({ uf: 'SC', valor: 100, propria: false, proximo: { vigenteDesde: day('2026-11-01'), valor: 1455 } })
  })

  it('agendado de Todas as UFs alcança a UF sem preço próprio, mas não a que tem', () => {
    const list = [row('*', '2026-01-01', { a_vista: 100 }), row('*', '2026-12-01', { a_vista: 110 }), row('PR', '2026-01-01', { a_vista: 150 })]
    expect(ufPriceSummary(list, 'MT', now).proximo).toEqual({ vigenteDesde: day('2026-12-01'), valor: 110 })
    expect(ufPriceSummary(list, 'PR', now).proximo).toBeNull()
    // Agendado com o mesmo preço não é mudança.
    expect(ufPriceSummary([row('*', '2026-01-01', { a_vista: 100 }), row('*', '2026-12-01', { a_vista: 100 })], '*', now).proximo).toBeNull()
  })
})

describe('linha do tempo e gravação por UF', () => {
  const now = new Date('2026-10-14T15:00:00.000-03:00')

  it('situação: a vigente de cada UF, as futuras agendadas e as substituídas anteriores', () => {
    expect(priceSituation(precos, precos[2]!, now)).toBe('vigente')
    expect(priceSituation(precos, precos[1]!, now)).toBe('anterior')
    expect(priceSituation(precos, precos[3]!, now)).toBe('agendado')
    expect(priceSituation(precos, precos[0]!, now)).toBe('vigente')
  })

  it('withPriceEntry substitui o mesmo dia da mesma UF e mantém o resto', () => {
    const result = withPriceEntry(precos, { uf: 'PR', vigenteDesde: day('2026-11-01'), valores: { a_vista: 1750 } })
    expect(result.filter((entry) => entry.uf === 'PR')).toHaveLength(3)
    expect(resolvePrice(result, { uf: 'PR', data: day('2026-11-02') })).toBe(1750)
    expect(withPriceEntry(precos, { uf: 'RS', vigenteDesde: day('2026-10-14'), valores: { a_vista: 1555 } })).toHaveLength(precos.length + 1)
  })

  it('withPriceRow (API): o mesmo preço que já vale na UF naquele dia não cria histórico; outro preço entra', () => {
    expect(withPriceRow(precos, { uf: 'PR', vigenteDesde: day('2026-10-14'), valores: { a_vista: 1610 } })).toHaveLength(precos.length)
    expect(withPriceRow(precos, { uf: '*', vigenteDesde: day('2026-10-14'), valores: { '2x': 52, a_vista: 100 } })).toHaveLength(precos.length)
    const changed = withPriceRow(precos, { uf: 'PR', vigenteDesde: day('2026-10-14'), valores: { a_vista: 1620 } })
    expect(changed).toHaveLength(precos.length + 1)
    expect(resolvePrice(changed, { uf: 'PR', data: now })).toBe(1620)
    // Sem preço próprio na UF: a linha entra mesmo igual ao de Todas as UFs.
    expect(withPriceRow(precos, { uf: 'RS', vigenteDesde: day('2026-10-14'), valores: { a_vista: 100 } })).toHaveLength(precos.length + 1)
  })

  it('total da condição: parcela × parcelas; total informado fica igual', () => {
    expect(conditionTotal(273, { parcelas: 6, valorInformado: 'parcela' })).toBe(1638)
    expect(conditionTotal(1638, { parcelas: 6, valorInformado: 'total' })).toBe(1638)
  })

  it('agrupa por UF: Todas as UFs primeiro, agendados do mais próximo, anteriores do mais recente', () => {
    const dto = (uf: string, vigenteDesde: string, situacao: 'vigente' | 'agendado' | 'anterior') => ({ uf, vigenteDesde, valores: { a_vista: 1 }, situacao, importada: false })
    const groups = groupPricesByUf([dto('PR', '2026-12-01', 'agendado'), dto('PR', '2026-11-01', 'agendado'), dto('*', '2026-01-01', 'vigente'), dto('PR', '2026-09-01', 'anterior'), dto('PR', '2026-10-01', 'vigente'), dto('PR', '2026-08-01', 'anterior'), dto('SC', '2026-11-01', 'agendado')])
    expect(groups.map((group) => group.uf)).toEqual(['*', 'PR', 'SC'])
    expect(groups[1]!.vigente?.vigenteDesde).toBe('2026-10-01')
    expect(groups[1]!.agendados.map((entry) => entry.vigenteDesde)).toEqual(['2026-11-01', '2026-12-01'])
    expect(groups[1]!.anteriores.map((entry) => entry.vigenteDesde)).toEqual(['2026-09-01', '2026-08-01'])
    expect(groups[2]!.vigente).toBeNull()
  })
})
