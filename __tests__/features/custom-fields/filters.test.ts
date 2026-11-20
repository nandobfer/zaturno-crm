import { describe, expect, it } from 'vitest'
import {
  decodeFieldFilter,
  encodeFieldFilter,
  fieldFilterQuery,
  isActiveFilter,
  validFieldFilters,
  type CustomFieldFilter,
} from '@/features/custom-fields/filters'

const filters: CustomFieldFilter[] = [
  { chave: 'categoria', tipo: 'opcoes', valores: ['Agro', 'Frota, pesada'] },
  { chave: 'vip', tipo: 'sim_nao', valor: false },
  { chave: 'frota', tipo: 'faixa', min: 10, max: null },
  { chave: 'cliente_desde', tipo: 'faixa', min: '2024-01-01', max: '2024-12-31' },
  { chave: 'obs', tipo: 'preenchido', valor: true },
]

describe('filtros por campo personalizado na lista de clientes', () => {
  it('URL: codifica e decodifica sem perda (vírgula da opção não quebra a lista); texto inválido → null', () => {
    for (const filter of filters) expect(decodeFieldFilter(encodeFieldFilter(filter))).toEqual(filter)
    expect(encodeFieldFilter(filters[0]!)).not.toContain(',')
    expect(decodeFieldFilter('categoria~xx~1')).toBeNull()
    expect(decodeFieldFilter('categoria~in~')).toBeNull()
  })

  it('Mongo: opções com $in, "não" pega quem não é sim, preenchido exclui vazio, faixa inclusiva', () => {
    expect(fieldFilterQuery(filters[0]!)).toEqual({ 'campos.categoria': { $in: ['Agro', 'Frota, pesada'] } })
    expect(fieldFilterQuery(filters[1]!)).toEqual({ 'campos.vip': { $ne: true } })
    expect(fieldFilterQuery(filters[2]!)).toEqual({ 'campos.frota': { $gte: 10 } })
    expect(fieldFilterQuery(filters[3]!)).toEqual({ 'campos.cliente_desde': { $gte: '2024-01-01', $lte: '2024-12-31' } })
    expect(fieldFilterQuery(filters[4]!)).toEqual({ 'campos.obs': { $nin: [null, ''] } })
  })

  it('filtro só vale no tipo certo e faixa sem limites não filtra', () => {
    expect(isActiveFilter({ tipo: 'lista' }, filters[0]!)).toBe(true)
    expect(isActiveFilter({ tipo: 'texto' }, filters[0]!)).toBe(false)
    expect(isActiveFilter({ tipo: 'numero' }, { chave: 'frota', tipo: 'faixa', min: null, max: null })).toBe(false)
  })

  it('opção com ~ não quebra o formato; % malformado vira filtro inválido (não erro)', () => {
    const tilde: CustomFieldFilter = { chave: 'categoria', tipo: 'opcoes', valores: ['A~B', '100%'] }
    expect(decodeFieldFilter(encodeFieldFilter(tilde))).toEqual(tilde)
    expect(decodeFieldFilter('categoria~in~%E0%A4%A')).toBeNull()
  })

  it('só os filtros que ainda valem: campo visível, marcado como filtro e do tipo certo', () => {
    const defs = [
      { chave: 'categoria', tipo: 'lista' as const, usos: { lista: false, filtro: true } },
      { chave: 'obs', tipo: 'texto' as const, usos: { lista: false, filtro: false } },
    ]
    const raw = ['categoria~in~Agro', 'obs~pr~1', 'arquivado~sn~1', 'categoria~fx~1~2', 'lixo']
    expect(validFieldFilters(raw, defs)).toEqual(['categoria~in~Agro'])
  })
})
