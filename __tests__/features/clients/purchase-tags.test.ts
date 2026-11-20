import { describe, expect, it } from 'vitest'
import { DEFAULT_PURCHASE_PROFILE, purchaseTagCondition, purchaseTags, type PurchaseFacts, type PurchaseProfile } from '@/features/clients/constants'

const NOW = new Date('2026-10-13T12:00:00Z')
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000)
const facts = (over: Partial<PurchaseFacts> = {}): PurchaseFacts => ({ status: 'ativo', ultimaCompraEm: ago(10), primeiraCompraEm: ago(400), frequencia12m: null, frequencia24m: null, ...over })
const tags = (over: Partial<PurchaseFacts>, profile: PurchaseProfile = DEFAULT_PURCHASE_PROFILE) => purchaseTags(facts(over), profile, NOW)

describe('tags de perfil de compra (padrão: 30 dias, 50%, 90 dias)', () => {
  it('Compra frequente: frequência de 12 meses até 30 dias e no ritmo (última compra até 1,5× a frequência)', () => {
    expect(tags({ frequencia12m: 20, ultimaCompraEm: ago(15) })).toEqual(['compra_frequente'])
    expect(tags({ frequencia12m: 20, ultimaCompraEm: ago(30) })).toEqual(['compra_frequente'])
    // Compra a cada 45 dias: não é frequente (passa do limite de 30).
    expect(tags({ frequencia12m: 45, ultimaCompraEm: ago(10) })).toEqual([])
  })

  it('Esfriando: ainda ativo, mas passou de 1,5× o próprio ritmo; sem frequência de 12 meses usa a de 24', () => {
    expect(tags({ frequencia12m: 20, ultimaCompraEm: ago(40) })).toEqual(['esfriando'])
    expect(tags({ frequencia12m: null, frequencia24m: 60, ultimaCompraEm: ago(100) })).toEqual(['esfriando'])
    // Em risco ou inativo pela situação de compra não é "esfriando" (já tem o selo da situação).
    expect(tags({ status: 'em_risco', frequencia12m: 20, ultimaCompraEm: ago(40) })).toEqual([])
    // Sem frequência nenhuma (sem histórico suficiente): nada.
    expect(tags({ ultimaCompraEm: ago(100) })).toEqual([])
  })

  it('Novo cliente: primeira compra há até 90 dias; pode vir junto com Compra frequente', () => {
    expect(tags({ primeiraCompraEm: ago(20), frequencia12m: 10, ultimaCompraEm: ago(5) })).toEqual(['compra_frequente', 'novo_cliente'])
    expect(tags({ primeiraCompraEm: ago(91) })).toEqual([])
  })

  it('configuração da empresa: limites e tolerância próprios; tag desligada não aparece', () => {
    const custom: PurchaseProfile = { compraFrequente: { ativo: true, dias: 60 }, esfriando: { ativo: false }, novoCliente: { ativo: true, dias: 30 }, toleranciaPct: 100 }
    expect(tags({ frequencia12m: 45, ultimaCompraEm: ago(80) }, custom)).toEqual(['compra_frequente'])
    expect(tags({ frequencia12m: 20, ultimaCompraEm: ago(50) }, custom)).toEqual([])
    expect(tags({ primeiraCompraEm: ago(40) }, custom)).toEqual([])
  })

  it('filtro: a mesma regra no Mongo; tag desligada não entra', () => {
    const ativo = { ultimaCompraEm: { $gte: ago(180) } }
    const frequente = purchaseTagCondition('compra_frequente', DEFAULT_PURCHASE_PROFILE, ativo, NOW)!
    expect(frequente.frequenciaCompra12mDias).toEqual({ $gt: 0, $lte: 30 })
    expect(JSON.stringify(frequente.$expr)).toContain(String(1.5 * 86_400_000))
    expect((purchaseTagCondition('esfriando', DEFAULT_PURCHASE_PROFILE, ativo, NOW) as { $and: unknown[] }).$and[0]).toBe(ativo)
    expect(purchaseTagCondition('novo_cliente', DEFAULT_PURCHASE_PROFILE, ativo, NOW)).toEqual({ primeiraCompraEm: { $gte: ago(90) } })
    expect(purchaseTagCondition('esfriando', { ...DEFAULT_PURCHASE_PROFILE, esfriando: { ativo: false } }, ativo, NOW)).toBeNull()
  })
})
