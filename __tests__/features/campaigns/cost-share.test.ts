import { describe, expect, it } from 'vitest'
import { shareCampaignCost } from '@/features/campaigns/utils/cost-share'

describe('rateio do custo real da campanha (D-44, ZC-37)', () => {
  it('número usado só pela campanha: o custo do período é todo dela', () => {
    const result = shareCampaignCost({ MARKETING: 100 }, [
      { pricingCategory: 'MARKETING', volume: 60, cost: 30 },
      { pricingCategory: 'MARKETING', volume: 40, cost: 20 },
    ])
    expect(result).toEqual({ custo: 50, porCategoria: [{ categoria: 'MARKETING', entregues: 100, volumeNumero: 100, custoNumero: 50, custo: 50 }] })
  })

  it('número compartilhado: custo médio por mensagem em cada categoria', () => {
    const result = shareCampaignCost({ MARKETING: 25, utility: 10 }, [
      { pricingCategory: 'MARKETING', volume: 100, cost: 80 },
      { pricingCategory: 'UTILITY', volume: 50, cost: 5 },
      { pricingCategory: 'SERVICE', volume: 30, cost: 0 },
    ])
    // 25/100 × 80 = 20; 10/50 × 5 = 1.
    expect(result.custo).toBe(21)
    expect(result.porCategoria.map((item) => [item.categoria, item.custo])).toEqual([
      ['MARKETING', 20],
      ['UTILITY', 1],
    ])
  })

  it('volume da Meta ainda menor que o da campanha: a proporção para em 100%', () => {
    expect(shareCampaignCost({ MARKETING: 120 }, [{ pricingCategory: 'MARKETING', volume: 80, cost: 40 }]).custo).toBe(40)
  })

  it('categoria sem pontos na Meta, ponto sem categoria e categoria sem entregues não somam custo', () => {
    const result = shareCampaignCost({ AUTHENTICATION: 5, MARKETING: 0 }, [
      { volume: 10, cost: 99 },
      { pricingCategory: 'MARKETING', volume: 10, cost: 7 },
    ])
    expect(result).toEqual({ custo: 0, porCategoria: [{ categoria: 'AUTHENTICATION', entregues: 5, volumeNumero: 0, custoNumero: 0, custo: 0 }] })
  })
})
