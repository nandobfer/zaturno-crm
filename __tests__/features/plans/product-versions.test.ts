import { describe, expect, it } from 'vitest'
import type { PlanDto } from '@/features/plans/types'
import { reconcileModeProducts, reconcilePlanPayments, type ModeProducts } from '@/features/plans/utils/product-versions'

const now = new Date('2026-11-23T12:00:00Z')
const plan = (over: Partial<PlanDto> = {}): PlanDto => ({
  id: 'terra',
  nome: 'Terra',
  publico: 'Equipes pequenas',
  precoMensal: 50,
  precoAnualMensal: 45,
  precoAnualTotal: 540,
  beneficios: [
    { rotulo: '4 usuários', feature: 'usuarios', valor: 4 },
    { rotulo: 'Vaga R$ 20', feature: 'vaga_adicional', valor: 20 },
  ],
  destaque: false,
  padrao: false,
  ativo: true,
  ...over,
})

/** Estado salvo com as três versões v1 já criadas no gateway. */
function synced(base: PlanDto = plan()): ModeProducts {
  const fresh = reconcileModeProducts(base, null, now)
  for (const slot of ['mensal', 'anual', 'vaga'] as const) fresh[slot] = { ...fresh[slot]!, productId: `prod_${slot}`, estado: 'sincronizado' }
  return fresh
}

const versions = (products: ModeProducts) => ({ mensal: products.mensal?.versao ?? null, anual: products.anual?.versao ?? null, vaga: products.vaga?.versao ?? null })

describe('produtos versionados dos planos (ZC-23)', () => {
  it('plano novo: v1 pendente de cada ciclo com preço, com o externalId da especificação', () => {
    const products = reconcileModeProducts(plan(), null, now)
    expect(versions(products)).toEqual({ mensal: 1, anual: 1, vaga: 1 })
    expect(products.mensal).toMatchObject({ estado: 'pendente', productId: null, precoCentavos: 5000, ciclo: 'mensal', externalId: 'zaturno-terra-mensal-v1' })
    expect(products.anual).toMatchObject({ precoCentavos: 54000, ciclo: 'anual', externalId: 'zaturno-terra-anual-v1' })
    expect(products.vaga).toMatchObject({ precoCentavos: 2000, ciclo: 'mensal', externalId: 'zaturno-terra-vaga-v1' })
  })

  it('nome ou público mudam → as três versionam; a anterior vai para o histórico sem ser arquivada ainda', () => {
    for (const change of [{ nome: 'Terra Plus' }, { publico: 'Outro público' }]) {
      const next = reconcileModeProducts(plan(change), synced(), now)
      expect(versions(next)).toEqual({ mensal: 2, anual: 2, vaga: 2 })
      expect(next.historico.map((ref) => [ref.externalId, ref.arquivadoEm ?? null])).toEqual([
        ['zaturno-terra-mensal-v1', null],
        ['zaturno-terra-anual-v1', null],
        ['zaturno-terra-vaga-v1', null],
      ])
    }
  })

  it('preço mensal → só o mensal; total do ano → só o anual; preço da vaga → só a vaga', () => {
    expect(versions(reconcileModeProducts(plan({ precoMensal: 60 }), synced(), now))).toEqual({ mensal: 2, anual: 1, vaga: 1 })
    expect(versions(reconcileModeProducts(plan({ precoAnualTotal: 600, precoAnualMensal: 50 }), synced(), now))).toEqual({ mensal: 1, anual: 2, vaga: 1 })
    const seat = plan({ beneficios: [{ rotulo: '4 usuários', feature: 'usuarios', valor: 4 }, { rotulo: 'Vaga R$ 25', feature: 'vaga_adicional', valor: 25 }] })
    expect(versions(reconcileModeProducts(seat, synced(), now))).toEqual({ mensal: 1, anual: 1, vaga: 2 })
  })

  it('benefícios (exceto o preço da vaga), destaque, padrão, ativo e o rótulo não versionam', () => {
    const same = plan({
      destaque: true,
      padrao: true,
      ativo: false,
      beneficios: [{ rotulo: '10 usuários', feature: 'usuarios', valor: 10 }, { rotulo: 'Outro rótulo', feature: 'vaga_adicional', valor: 20 }, { rotulo: 'x', feature: 'clientes', valor: 5 }],
    })
    const before = synced()
    const next = reconcileModeProducts(same, before, now)
    expect(next.mensal).toEqual(before.mensal)
    expect(next.anual).toEqual(before.anual)
    expect(next.vaga).toEqual(before.vaga)
    expect(next.historico).toEqual([])
  })

  it('preço 0 → sem produto daquele ciclo; sem vaga → sem produto de vaga; voltar a ter preço cria a versão seguinte', () => {
    const free = reconcileModeProducts(plan({ precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0, beneficios: [] }), synced(), now)
    expect(versions(free)).toEqual({ mensal: null, anual: null, vaga: null })
    expect(free.historico).toHaveLength(3)
    const back = reconcileModeProducts(plan(), free, now)
    expect(versions(back)).toEqual({ mensal: 2, anual: 2, vaga: 2 })
  })

  it('a concilia\u00e7\u00e3o mant\u00e9m os gateways e modos j\u00e1 usados (trocar de modo preserva as refer\u00eancias)', () => {
    const payments = reconcilePlanPayments(plan(), { abacatepay: { producao: synced() } }, [{ gateway: 'abacatepay', modo: 'teste' }], now)
    expect(Object.keys(payments.abacatepay!).sort()).toEqual(['producao', 'teste'])
    expect(payments.abacatepay!.producao!.mensal?.productId).toBe('prod_mensal')
    expect(payments.abacatepay!.teste!.mensal?.estado).toBe('pendente')
  })
})
