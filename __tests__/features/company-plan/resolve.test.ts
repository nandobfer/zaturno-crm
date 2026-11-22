import { describe, expect, it } from 'vitest'
import { planLimitOf, resolveCompanyPlan } from '@/features/company-plan/utils/resolve'
import type { PlanDto } from '@/features/plans/types'

const plan = (id: string, over: Partial<PlanDto> = {}): PlanDto => ({
  id,
  nome: id,
  publico: '',
  precoMensal: 0,
  precoAnualMensal: 0,
  precoAnualTotal: 0,
  beneficios: [{ rotulo: 'Até 5 clientes', feature: 'clientes', valor: 5 }],
  destaque: false,
  padrao: false,
  ativo: true,
  ...over,
})
const now = new Date('2026-11-22T12:00:00Z')
const lua = plan('lua', { padrao: true })
const terra = plan('terra')

describe('plano em vigor da empresa (ZC-12)', () => {
  it('empresa sem plano (anterior à regra) segue o padrão a partir de agora', () => {
    const resolved = resolveCompanyPlan(null, [lua, terra], now)
    expect(resolved.plano?.id).toBe('lua')
    expect(resolved.correction).toMatchObject({ escolhidoId: null, cobranca: 'mensal', vigenteId: 'lua', desde: now })
  })

  it('segue o padrão: quando o padrão muda, passa ao novo com ciclo novo', () => {
    const state = { escolhidoId: null, cobranca: 'mensal' as const, vigenteId: 'lua', desde: new Date('2026-10-01T00:00:00Z'), descontinuado: null }
    expect(resolveCompanyPlan(state, [lua, terra], now)).toMatchObject({ plano: { id: 'lua' }, correction: null })
    const changed = resolveCompanyPlan(state, [plan('lua'), plan('terra', { padrao: true })], now)
    expect(changed.plano?.id).toBe('terra')
    expect(changed.correction).toMatchObject({ vigenteId: 'terra', desde: now })
  })

  it('plano escolhido descontinuado vale até o fim da vigência e depois volta ao padrão, com ciclo novo no fim da vigência', () => {
    const ate = new Date('2026-12-01T00:00:00Z')
    const state = { escolhidoId: 'terra', cobranca: 'mensal' as const, vigenteId: 'terra', desde: new Date('2026-11-01T00:00:00Z'), descontinuado: { plano: terra, ate } }
    const before = resolveCompanyPlan(state, [lua], now)
    expect(before).toMatchObject({ plano: { id: 'terra' }, descontinuadoAte: ate, correction: null })
    const after = resolveCompanyPlan(state, [lua], new Date('2026-12-02T00:00:00Z'))
    expect(after.plano?.id).toBe('lua')
    expect(after.correction).toMatchObject({ escolhidoId: null, cobranca: 'mensal', vigenteId: 'lua', desde: ate, descontinuado: null })
  })

  it('plano desativado sem aviso gravado ganha o aviso com o fim da vigência; reativado, o aviso some', () => {
    const state = { escolhidoId: 'terra', cobranca: 'anual' as const, vigenteId: 'terra', desde: new Date('2026-03-10T15:00:00Z'), descontinuado: null }
    const inactive = resolveCompanyPlan(state, [lua, plan('terra', { ativo: false })], now)
    expect(inactive.plano?.id).toBe('terra')
    expect(inactive.correction?.descontinuado?.ate.toISOString()).toBe('2027-03-10T15:00:00.000Z')
    const reactivated = resolveCompanyPlan({ ...state, descontinuado: { plano: terra, ate: new Date('2027-03-10T15:00:00Z') } }, [lua, terra], now)
    expect(reactivated.correction).toMatchObject({ descontinuado: null })
  })

  it('plano escolhido excluído sem retrato volta ao padrão na hora', () => {
    const state = { escolhidoId: 'sumiu', cobranca: 'mensal' as const, vigenteId: 'sumiu', desde: new Date('2026-11-01T00:00:00Z'), descontinuado: null }
    expect(resolveCompanyPlan(state, [lua], now).correction).toMatchObject({ vigenteId: 'lua', desde: now })
  })

  it('limite: número, "Ilimitado" (null) ou não declarado (undefined = sem limite)', () => {
    const p = plan('x', { beneficios: [{ rotulo: 'a', feature: 'clientes', valor: 0 }, { rotulo: 'b', feature: 'filiais', valor: null }] })
    expect(planLimitOf(p, 'clientes')).toBe(0)
    expect(planLimitOf(p, 'filiais')).toBeNull()
    expect(planLimitOf(p, 'usuarios')).toBeUndefined()
  })
})
