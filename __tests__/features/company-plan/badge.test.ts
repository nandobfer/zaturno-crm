import { describe, expect, it } from 'vitest'
import { companyPlanBadge } from '@/features/company-plan/utils/badge'
import type { PlanDto } from '@/features/plans/types'

const plan = (id: string, over: Partial<PlanDto> = {}): PlanDto => ({
  id,
  nome: id.toUpperCase(),
  publico: '',
  precoMensal: 0,
  precoAnualMensal: 0,
  precoAnualTotal: 0,
  beneficios: [],
  destaque: false,
  padrao: false,
  ativo: true,
  ...over,
})
const now = new Date('2026-11-22T12:00:00Z')
const lua = plan('lua', { padrao: true })
const terra = plan('terra')

describe('selo do plano no hub (ZC-12)', () => {
  it('empresa sem plano gravado (anterior à regra) mostra o padrão', () => {
    expect(companyPlanBadge(undefined, [lua, terra], now)).toEqual({ id: 'lua', nome: 'LUA', descontinuadoAte: null })
  })

  it('segue o padrão e plano escolhido (datas gravadas como texto também valem)', () => {
    const desde = '2026-11-01T03:00:00.000Z'
    expect(companyPlanBadge({ escolhidoId: null, cobranca: 'mensal', vigenteId: 'lua', desde }, [lua, terra], now)?.id).toBe('lua')
    expect(companyPlanBadge({ escolhidoId: 'terra', cobranca: 'anual', vigenteId: 'terra', desde }, [lua, terra], now)?.nome).toBe('TERRA')
  })

  it('descontinuado: antes do fim da vigência, o retrato com a data; depois, volta ao padrão', () => {
    const ate = new Date('2026-12-01T03:00:00.000Z')
    const state = { escolhidoId: 'terra', cobranca: 'mensal', vigenteId: 'terra', desde: new Date('2026-11-01T03:00:00.000Z'), descontinuado: { plano: terra, ate } }
    expect(companyPlanBadge(state, [lua], now)).toEqual({ id: 'terra', nome: 'TERRA', descontinuadoAte: ate.toISOString() })
    expect(companyPlanBadge(state, [lua], new Date('2026-12-02T00:00:00Z'))).toEqual({ id: 'lua', nome: 'LUA', descontinuadoAte: null })
  })

  it('sem plano padrão nem plano nenhum: sem selo', () => {
    expect(companyPlanBadge(undefined, [], now)).toBeNull()
  })
})
