import { describe, expect, it } from 'vitest'
import { costOccurrences } from '@/features/alerts/rules/whatsapp-cost-rule'
import { costBannerMessage, shouldShowCostBanner } from '@/features/company-plan/utils/cost-banner'
import { DEFAULT_COST_ALERT_CONFIG, whatsappCostAlertConfigSchema } from '@/features/whatsapp/costs/alert-config'
import { ALERT_TYPE_DEFS } from '@/features/alerts/constants'
import type { SpendBasis } from '@/features/whatsapp/costs/spend-status'

const CICLO = { inicio: new Date('2026-11-01T12:00:00Z'), fim: new Date('2026-12-01T12:00:00Z') }
const basis = (totalReais: number, over: Partial<SpendBasis> = {}): SpendBasis => ({
  ciclo: CICLO,
  planoNome: 'Lua',
  planLimit: null,
  settings: { empresa: { limite: 100, aoAtingir: 'so_avisar' }, numeros: [] },
  limiares: { aviso: 80, critico: 100 },
  totalMicros: Math.round(totalReais * 1_000_000),
  porNumero: {},
  titles: new Map(),
  ...over,
})

describe('alerta "Custo do WhatsApp perto do limite" (ZC-45)', () => {
  it('nasce desligado e a configuração padrão é 80% / 100%, menor limite, empresa e todos os números, com faixa', () => {
    expect(ALERT_TYPE_DEFS.custo_whatsapp.padraoLigado).toBe(false)
    expect(DEFAULT_COST_ALERT_CONFIG).toEqual({ percentualAviso: 80, percentualCritico: 100, limite: 'menor', escopo: { empresa: true, numeros: 'todos' }, faixaTopo: true })
    expect(whatsappCostAlertConfigSchema.safeParse({ ...DEFAULT_COST_ALERT_CONFIG, percentualCritico: 80 }).success).toBe(false)
  })

  it('abaixo do aviso não abre; no aviso abre Atenção; no crítico a chave muda (fecha a de aviso e abre Agir agora)', () => {
    expect(costOccurrences(basis(79.99), null, 'c1')).toEqual([])
    const aviso = costOccurrences(basis(85), null, 'c1')
    expect(aviso).toHaveLength(1)
    expect(aviso[0]).toMatchObject({ faixa: 'atencao', responsavelId: null, filialId: null, ref: { tipo: 'whatsapp_costs' } })
    expect(aviso[0]!.chave).toBe(`${CICLO.inicio.toISOString()}:empresa:aviso`)
    const critico = costOccurrences(basis(100), null, 'c1')
    expect(critico[0]!.chave).toBe(`${CICLO.inicio.toISOString()}:empresa:critico`)
    expect(critico[0]).toMatchObject({ faixa: 'agir_agora', titulo: 'Limite mensal de gasto com WhatsApp atingido' })
  })

  it('a chave leva o início do ciclo: virar o mês do plano fecha a ocorrência anterior', () => {
    const next = costOccurrences(basis(85, { ciclo: { inicio: CICLO.fim, fim: new Date('2027-01-01T12:00:00Z') } }), null, 'c1')
    expect(next[0]!.chave.startsWith(CICLO.fim.toISOString())).toBe(true)
  })

  it('"Só o do plano" ignora o limite da empresa; números entram com o próprio limite', () => {
    expect(costOccurrences(basis(85), { ...DEFAULT_COST_ALERT_CONFIG, limite: 'plano' }, 'c1')).toEqual([])
    const numbers = basis(10, {
      settings: { empresa: { limite: null, aoAtingir: 'so_avisar' }, numeros: [{ whatsappNumberId: 'n1', limite: 10, aoAtingir: 'so_avisar' }] },
      porNumero: { n1: 9_000_000 },
      titles: new Map([['n1', 'Loja Centro']]),
    })
    const [occurrence] = costOccurrences(numbers, null, 'c1')
    expect(occurrence).toMatchObject({ chave: `${CICLO.inicio.toISOString()}:n1:aviso`, titulo: 'Gasto com WhatsApp em 90% do limite mensal · Loja Centro' })
  })
})

describe('faixa de custo no topo', () => {
  it('textos e reaparecimento: fechada volta no dia seguinte ou ao subir de faixa', () => {
    expect(costBannerMessage('aviso', 85)).toBe('O gasto com WhatsApp chegou a 85% do limite mensal')
    expect(costBannerMessage('atingido', 100)).toBe('O limite mensal de gasto com WhatsApp foi atingido')
    const dismissal = { dia: '2026-11-25', nivel: 'aviso' as const }
    expect(shouldShowCostBanner({ nivel: 'aviso', percent: 85 }, dismissal, '2026-11-25')).toBe(false)
    expect(shouldShowCostBanner({ nivel: 'aviso', percent: 85 }, dismissal, '2026-11-26')).toBe(true)
    expect(shouldShowCostBanner({ nivel: 'critico', percent: 95 }, dismissal, '2026-11-25')).toBe(true)
    expect(shouldShowCostBanner({ nivel: null, percent: null }, null, '2026-11-25')).toBe(false)
  })
})
