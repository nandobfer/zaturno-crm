import { describe, expect, it } from 'vitest'
import { planBannerMessage, planLimitMessage, usageLevel, usagePercent } from '@/features/company-plan/utils/usage-level'
import { localDay, redUsages, shouldShowBanner } from '@/features/company-plan/utils/banner'

const limiares = { alerta: 80, critico: 95 }
const item = (feature: 'clientes' | 'filiais' | 'usuarios', usado: number, limite: number | null) => ({ feature, label: feature, usado, limite, janela: null })

describe('limiares e textos do plano (ZC-12)', () => {
  it('verde até o primeiro ponto, amarelo entre os pontos, vermelho a partir do segundo; limite 0 = 100%', () => {
    expect(usageLevel(usagePercent(79, 100), limiares)).toBe('ok')
    expect(usageLevel(usagePercent(80, 100), limiares)).toBe('alerta')
    expect(usageLevel(usagePercent(95, 100), limiares)).toBe('critico')
    expect(usagePercent(0, 0)).toBe(100)
    expect(usagePercent(3, null)).toBeNull()
  })

  it('arredonda para baixo: 100% e "atingiu o limite" só quando o uso chega ao limite (o ponto do bloqueio)', () => {
    expect(usagePercent(1497, 1500)).toBe(99)
    // Sem erro de ponto flutuante: (57 / 100) * 100 = 56,999… em JS.
    expect(usagePercent(57, 100)).toBe(57)
    expect(usagePercent(29, 100)).toBe(29)
    expect(usagePercent(58, 100)).toBe(58)
    expect(usageLevel(usagePercent(57, 100), { alerta: 57, critico: 95 })).toBe('alerta')
    expect(usageLevel(usagePercent(1497, 1500), limiares)).toBe('critico')
    expect(planBannerMessage('clientes', usagePercent(1497, 1500)!)).toBe('Você já usou 99% de clientes cadastrados do seu plano.')
    expect(usagePercent(1499, 1500)).toBe(99)
    expect(usagePercent(1500, 1500)).toBe(100)
    expect(planBannerMessage('clientes', usagePercent(1500, 1500)!)).toBe('Você atingiu o limite de clientes cadastrados do seu plano.')
    expect(usagePercent(1600, 1500)).toBe(106)
    // 94,6% fica no amarelo com o segundo ponto em 95.
    expect(usageLevel(usagePercent(946, 1000), limiares)).toBe('alerta')
  })

  it('texto do bloqueio, com o saldo nas operações em lote', () => {
    const details = { feature: 'clientes' as const, plano: 'Lua', limite: 1500, necessario: 10, saldo: 3 }
    expect(planLimitMessage(details)).toBe('Seu plano Lua permite 1.500 clientes cadastrados. Para continuar, melhore o seu plano.')
    expect(planLimitMessage(details, true)).toBe('Seu plano Lua permite 1.500 clientes cadastrados. Para continuar, melhore o seu plano. Esta operação precisa de 10, e restam 3.')
  })

  it('faixa do topo: percentual ou limite atingido', () => {
    expect(planBannerMessage('clientes', 96)).toBe('Você já usou 96% de clientes cadastrados do seu plano.')
    expect(planBannerMessage('clientes', 100)).toBe('Você atingiu o limite de clientes cadastrados do seu plano.')
  })

  it('faixa fechada volta no dia seguinte ou quando outro recurso entra no vermelho', () => {
    const red = redUsages([item('clientes', 96, 100), item('filiais', 1, 10), item('usuarios', 5, null)], limiares)
    expect(red).toEqual([{ feature: 'clientes', percent: 96 }])
    const today = localDay(new Date(2026, 10, 22))
    expect(today).toBe('2026-11-22')
    expect(shouldShowBanner(red, null, today)).toBe(true)
    expect(shouldShowBanner(red, { dia: today, features: ['clientes'] }, today)).toBe(false)
    expect(shouldShowBanner(red, { dia: '2026-11-21', features: ['clientes'] }, today)).toBe(true)
    const more = redUsages([item('clientes', 96, 100), item('filiais', 10, 10)], limiares)
    expect(shouldShowBanner(more, { dia: today, features: ['clientes'] }, today)).toBe(true)
    expect(shouldShowBanner([], null, today)).toBe(false)
  })
})
