import { describe, expect, it } from 'vitest'
import { classifyImportance } from '@/features/client-importance/engine/importance'
import { importanceSettingsSchema } from '@/features/client-importance/schemas'
import { importanceFilter, importanceOf, revenueText } from '@/features/client-importance/utils/importance'

const CUTS = { corteAlta: 80, corteMedia: 95 }
const rows = (values: Record<string, number | null>) => Object.entries(values).map(([id, valor]) => ({ id, valor }))
const levels = (result: Map<string, string>) => Object.fromEntries(result)

describe('classifyImportance (curva de Pareto, issue #87)', () => {
  it('cliente que sozinho representa 30% do faturamento fica Alta (critério 1)', () => {
    const result = classifyImportance(rows({ a: 30, b: 25, c: 20, d: 10, e: 8, f: 4, g: 3 }), CUTS)
    expect(result.get('a')).toBe('alta')
  })

  it('Alta até 80%, Média até 95%, Baixa o restante com faturamento', () => {
    // Acumulado antes de cada um: a 0%, b 40%, c 70% (cruza 80% → Alta), d 85%, e 93% (cruza 95% → Média), f 97%.
    const result = classifyImportance(rows({ a: 40, b: 30, c: 15, d: 8, e: 4, f: 3 }), CUTS)
    expect(levels(result)).toEqual({ a: 'alta', b: 'alta', c: 'alta', d: 'media', e: 'media', f: 'baixa' })
  })

  it('o maior cliente com faturamento é sempre Alta, mesmo acima do corte', () => {
    const result = classifyImportance(rows({ a: 99, b: 1 }), { corteAlta: 1, corteMedia: 2 })
    expect(levels(result)).toEqual({ a: 'alta', b: 'baixa' })
  })

  it('cliente sem faturamento em 12 meses fica Sem compra (critério 2)', () => {
    const result = classifyImportance(rows({ a: 100, b: 0, c: null }), CUTS)
    expect(levels(result)).toEqual({ a: 'alta', b: 'sem_compra', c: 'sem_compra' })
  })

  it('mudar o corte de Alta de 80% para 70% muda a classificação (critério 3)', () => {
    const input = rows({ a: 40, b: 30, c: 15, d: 8, e: 4, f: 3 })
    expect(classifyImportance(input, CUTS).get('c')).toBe('alta')
    expect(classifyImportance(input, { corteAlta: 70, corteMedia: 95 }).get('c')).toBe('media')
  })

  it('empates (mesmo valor) ficam na mesma faixa', () => {
    const result = classifyImportance(rows({ a: 50, b: 25, c: 25 }), { corteAlta: 60, corteMedia: 95 })
    expect(levels(result)).toEqual({ a: 'alta', b: 'alta', c: 'alta' })
  })
})

describe('configuração e textos', () => {
  it('cortes inteiros entre 1% e 100%, e o de Média maior que o de Alta', () => {
    expect(importanceSettingsSchema.safeParse({ corteAlta: 80, corteMedia: 95, atrasadasPrimeiro: true }).success).toBe(true)
    const equal = importanceSettingsSchema.safeParse({ corteAlta: 80, corteMedia: 80, atrasadasPrimeiro: true })
    expect(equal.success).toBe(false)
    expect(equal.error?.issues[0]).toMatchObject({ path: ['corteMedia'], message: 'O corte de Média deve ser maior que o de Alta' })
    expect(importanceSettingsSchema.safeParse({ corteAlta: 0, corteMedia: 95, atrasadasPrimeiro: true }).success).toBe(false)
    expect(importanceSettingsSchema.safeParse({ corteAlta: 80, corteMedia: 101, atrasadasPrimeiro: true }).success).toBe(false)
  })

  it('faturamento: "R$ X em 12 meses" ou "Sem faturamento em 12 meses"', () => {
    expect(revenueText(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50 em 12 meses')
    expect(revenueText(0)).toBe('Sem faturamento em 12 meses')
  })

  it('cliente ainda sem cálculo conta como Sem compra no DTO e no filtro', () => {
    expect(importanceOf(null)).toEqual({ nivel: 'sem_compra', faturamento12m: 0 })
    expect(importanceFilter(['sem_compra'])).toEqual({ 'importancia.nivel': { $in: ['sem_compra', null] } })
    expect(importanceFilter(['alta', 'media', 'baixa', 'sem_compra'])).toBeNull()
  })
})
