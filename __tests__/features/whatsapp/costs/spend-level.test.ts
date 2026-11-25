import { describe, expect, it } from 'vitest'
import { monthlyWindow } from '@/features/company-plan/utils/cycle'
import { SPEND_ACTIONS, type SendOrigin } from '@/features/whatsapp/costs/constants'
import { blocksSend, computeLimitState, spendPercent, type LimitStateInput } from '@/features/whatsapp/costs/spend-level'

const reais = (value: number) => Math.round(value * 1_000_000)
const LIMIARES = { aviso: 80, critico: 100 }
const base = (over: Partial<LimitStateInput> = {}): LimitStateInput => ({
  escopo: 'empresa',
  consumoMicros: 0,
  companyTotalMicros: 0,
  plano: null,
  empresa: null,
  numero: null,
  aoAtingirEmpresa: 'so_avisar',
  aoAtingirNumero: 'so_avisar',
  limiares: LIMIARES,
  ...over,
})
const company = (consumo: number, over: Partial<LimitStateInput> = {}) => computeLimitState(base({ consumoMicros: reais(consumo), companyTotalMicros: reais(consumo), ...over }))

describe('percentual e limite atingido: mesma condição do bloqueio', () => {
  it('1497 de 1500 = 99% e não atingido; exatamente no limite = 100% e atingido; acima mostra o excedido', () => {
    expect(company(1497, { empresa: 1500 })).toMatchObject({ percent: 99, atingido: false, nivel: 'atencao', acaoEfetiva: 'so_avisar' })
    expect(company(1500, { empresa: 1500, aoAtingirEmpresa: 'bloquear_todos' })).toMatchObject({ percent: 100, atingido: true, nivel: 'atingido', acaoEfetiva: 'bloquear_todos' })
    expect(company(1510.5, { empresa: 1500 })).toMatchObject({ atingido: true, excedido: 10.5 })
  })

  it('dízima arredonda para baixo (57 de 100) e 99,99 de 100 não vira 100%', () => {
    expect(spendPercent(reais(57), 100)).toBe(57)
    expect(spendPercent(reais(99.99), 100)).toBe(99)
    expect(spendPercent(reais(2), 3)).toBe(66)
  })
})

describe('vale o menor limite e a ação mais rígida', () => {
  it('empresa: menor entre empresa e plano', () => {
    expect(company(10, { plano: 500, empresa: 300 }).vigente).toEqual({ valor: 300, origem: 'empresa' })
    expect(company(10, { plano: 200, empresa: 300 }).vigente).toEqual({ valor: 200, origem: 'plano' })
    expect(company(10).vigente).toBeNull()
  })

  it('o plano atingido sempre bloqueia todos os envios, mesmo com a empresa em "Só avisar" (R3)', () => {
    expect(company(200, { plano: 200, empresa: 1000 }).acaoEfetiva).toBe('bloquear_todos')
  })

  it('número: menor entre número, empresa e plano; ação mais rígida entre os atingidos', () => {
    const state = computeLimitState(base({ escopo: 'numero', consumoMicros: reais(50), companyTotalMicros: reais(120), numero: 50, empresa: 100, aoAtingirNumero: 'pausar_campanhas', aoAtingirEmpresa: 'bloquear_templates' }))
    expect(state.vigente).toEqual({ valor: 50, origem: 'numero' })
    expect(state.atingido).toBe(true)
    expect(state.acaoEfetiva).toBe('bloquear_templates')
  })
})

describe('o que cada comportamento bloqueia (R1)', () => {
  const origins: SendOrigin[] = ['campanha', 'agente', 'manual', 'automatico', 'outros']
  it('matriz: ações × origens × template/texto/reação', () => {
    for (const origem of origins) {
      expect(blocksSend('so_avisar', origem, 'template')).toBe(false)
      expect(blocksSend('pausar_campanhas', origem, 'template')).toBe(origem === 'campanha')
      expect(blocksSend('bloquear_templates', origem, 'template')).toBe(true)
      expect(blocksSend('bloquear_templates', origem, 'other')).toBe(origem === 'campanha' || origem === 'automatico')
      expect(blocksSend('bloquear_todos', origem, 'other')).toBe(true)
      for (const action of SPEND_ACTIONS) expect(blocksSend(action, origem, 'reaction')).toBe(false)
    }
  })
})

describe('ciclo = mês do plano, derivado de desde', () => {
  it('entrada no dia 31 atravessa mês curto e volta ao 31; janelas consecutivas por addMonths(desde, k)', () => {
    const desde = new Date('2026-01-31T15:00:00Z')
    expect(monthlyWindow(desde, new Date('2026-03-01T00:00:00Z'))).toEqual({ inicio: new Date('2026-02-28T15:00:00Z'), fim: new Date('2026-03-31T15:00:00Z') })
    expect(monthlyWindow(desde, new Date('2026-04-01T00:00:00Z'))).toEqual({ inicio: new Date('2026-03-31T15:00:00Z'), fim: new Date('2026-04-30T15:00:00Z') })
  })
})
