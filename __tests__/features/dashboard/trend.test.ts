import { describe, expect, it } from 'vitest'
import { indicator, trend } from '@/features/dashboard/utils/trend'
import { resolvePeriod } from '@/features/dashboard/utils/period'
import { dashboardTabs, initialTab } from '@/features/dashboard/utils/tabs'
import type { PermissionKey } from '@/lib/permissions/catalog'

const brt = (iso: string) => new Date(`${iso}-03:00`)

describe('tendência (FR-063)', () => {
  it('variação menor que 2% é estável', () => {
    expect(trend(101.9, 100)).toBe('estavel')
    expect(trend(98.1, 100)).toBe('estavel')
    expect(trend(102, 100)).toBe('alta')
    expect(trend(97, 100)).toBe('baixa')
  })

  it('sem base anterior quando não há comparação ou o anterior é zero', () => {
    expect(trend(10, null)).toBe('sem_base')
    expect(trend(10, 0)).toBe('sem_base')
    expect(indicator(5, undefined)).toEqual({ valor: 5, anterior: null, tendencia: 'sem_base' })
  })
})

describe('períodos (FR-062)', () => {
  const now = brt('2026-09-24T15:00:00')

  it('período anterior tem o mesmo tamanho', () => {
    const p = resolvePeriod({ periodo: '7d' }, now)
    expect(p.inicio!.toISOString()).toBe(brt('2026-09-18T00:00:00').toISOString())
    expect(p.anterior!.fim.toISOString()).toBe(p.inicio!.toISOString())
    expect(p.anterior!.inicio.getTime()).toBe(p.inicio!.getTime() - (p.fim.getTime() - p.inicio!.getTime()))
  })

  it('"Todo o período" não compara; "Hoje" começa à meia-noite de Brasília; "Este mês" no dia 1', () => {
    expect(resolvePeriod({ periodo: 'todo' }, now)).toMatchObject({ inicio: null, anterior: null })
    expect(resolvePeriod({ periodo: 'hoje' }, now).inicio!.toISOString()).toBe(brt('2026-09-24T00:00:00').toISOString())
    expect(resolvePeriod({ periodo: 'mes' }, now).inicio!.toISOString()).toBe(brt('2026-09-01T00:00:00').toISOString())
  })

  it('personalizado inclui o dia final inteiro', () => {
    const p = resolvePeriod({ periodo: 'personalizado', de: new Date('2026-09-01T12:00:00Z'), ate: new Date('2026-09-10T12:00:00Z') }, now)
    expect(p.fim.toISOString()).toBe(new Date(brt('2026-09-11T00:00:00').getTime() - 1).toISOString())
  })

  it('personalizado com início depois do fim vale como o mesmo intervalo na ordem certa', () => {
    const de = new Date('2026-10-01T15:00:00Z')
    const ate = new Date('2026-10-25T15:00:00Z')
    const invertido = resolvePeriod({ periodo: 'personalizado', de: ate, ate: de }, now)
    expect(invertido).toEqual(resolvePeriod({ periodo: 'personalizado', de, ate }, now))
    expect(invertido.inicio!.toISOString()).toBe(brt('2026-10-01T00:00:00').toISOString())
    expect(invertido.fim.toISOString()).toBe(new Date(brt('2026-10-26T00:00:00').getTime() - 1).toISOString())
    expect(invertido.anterior!.fim.getTime()).toBeLessThanOrEqual(invertido.inicio!.getTime())
  })
})

describe('abas por papel (FR-061/FR-070)', () => {
  const perms = (...keys: PermissionKey[]) => (key: PermissionKey) => keys.includes(key)

  it('Vendedor: Minhas filas e Meus resultados; Gerente: Time, Resultados, Campanhas; Diretoria: Resultados, Base, Campanhas', () => {
    expect(dashboardTabs(perms('dashboard.view'))).toEqual(['meu-dia', 'meus-resultados'])
    expect(dashboardTabs(perms('dashboard.view', 'dashboard.team', 'dashboard.results', 'dashboard.campaigns'))).toEqual(['time', 'resultados', 'campanhas'])
    expect(dashboardTabs(perms('dashboard.view', 'dashboard.results', 'dashboard.base', 'dashboard.campaigns'))).toEqual(['resultados', 'base', 'campanhas'])
    expect(dashboardTabs(perms())).toEqual([])
  })

  it('lembra a última aba se ainda permitida', () => {
    expect(initialTab(['time', 'resultados'], 'resultados')).toBe('resultados')
    expect(initialTab(['time', 'resultados'], 'base')).toBe('time')
    expect(initialTab([], null)).toBeNull()
  })
})
