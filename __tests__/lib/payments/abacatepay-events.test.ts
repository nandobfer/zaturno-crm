import { describe, expect, it } from 'vitest'
import { cancelCauseOf, normalizeAbacateEvent } from '@/lib/payments/abacatepay/events'

const subscription = (over: Record<string, unknown> = {}) => ({
  id: 'subs_1',
  amount: 5000,
  currency: 'BRL',
  method: 'CARD',
  status: 'ACTIVE',
  frequency: 'MONTHLY',
  createdAt: '2026-11-05T15:00:00.000Z',
  updatedAt: '2026-11-05T15:00:01.000Z',
  canceledAt: null,
  cancelledDueTo: null,
  cancelPolicy: null,
  ...over,
})

const event = (name: string, data: Record<string, unknown> = {}, over: Record<string, unknown> = {}) => ({
  id: 'log_1',
  event: name,
  apiVersion: 2,
  devMode: true,
  data: {
    subscription: subscription(),
    customer: { id: 'cust_1', taxId: '12.***.***/0001-**' },
    checkout: { id: 'bill_1', externalId: 'zaturno-x', items: [{ id: 'prod_1', quantity: 3 }], metadata: { tipo: 'vagas', companyId: 'c1', planoId: 'terra', versao: 2, vagas: 3 } },
    payment: { id: 'pay_1', amount: 15000, paidAmount: 15000, status: 'PAID', createdAt: '2026-11-05T15:00:00.000Z' },
    ...data,
  },
  ...over,
})

describe('eventos do AbacatePay normalizados (ZC-23)', () => {
  it('cada evento de assinatura vira o tipo interno; trial_started conta como contratação (sem teste grátis, D19)', () => {
    expect(normalizeAbacateEvent(event('subscription.completed'))?.tipo).toBe('contratada')
    expect(normalizeAbacateEvent(event('subscription.trial_started'))?.tipo).toBe('contratada')
    expect(normalizeAbacateEvent(event('subscription.renewed'))?.tipo).toBe('renovada')
    expect(normalizeAbacateEvent(event('subscription.payment_failed'))?.tipo).toBe('cobranca_falhou')
    expect(normalizeAbacateEvent(event('subscription.cancelled'))?.tipo).toBe('cancelada')
  })

  it('lê assinatura, cliente, checkout, quantidade, metadata, pagamento e modo (devMode = Modo Teste)', () => {
    const normalized = normalizeAbacateEvent(event('subscription.completed'))!
    expect(normalized).toMatchObject({
      eventId: 'log_1',
      modo: 'teste',
      subscriptionId: 'subs_1',
      subscriptionStatus: 'ativa',
      valorCentavos: 5000,
      ciclo: 'mensal',
      customerId: 'cust_1',
      checkoutId: 'bill_1',
      quantidade: 3,
      negocio: 'vagas',
      pagamento: { paymentId: 'pay_1', valorCentavos: 15000, aprovado: true },
    })
    expect(normalized.assinaturaCriadaEm?.toISOString()).toBe('2026-11-05T15:00:00.000Z')
    expect(normalizeAbacateEvent(event('subscription.completed', {}, { devMode: false }))?.modo).toBe('producao')
  })

  it('plan_changed: pendente (status PENDING ou pendingUpdateId) com o novo valor × aplicado', () => {
    expect(normalizeAbacateEvent(event('subscription.plan_changed', { status: 'PENDING', newAmount: 9000 }))).toMatchObject({ tipo: 'troca_pendente', trocaValorCentavos: 9000 })
    expect(normalizeAbacateEvent(event('subscription.plan_changed', { pendingUpdateId: 'upd_1' }))?.tipo).toBe('troca_pendente')
    expect(normalizeAbacateEvent(event('subscription.plan_changed'))).toMatchObject({ tipo: 'troca_aplicada', trocaValorCentavos: null })
  })

  it('as causas de cancelamento documentadas', () => {
    expect(cancelCauseOf(null)).toBe('por_nos')
    expect(cancelCauseOf('Cancelada pelo cliente no portal: motivo x')).toBe('portal_fim_ciclo')
    expect(cancelCauseOf('Cancelada pelo reembolso pedido pelo cliente no portal')).toBe('reembolso')
    expect(cancelCauseOf('dispute_opened')).toBe('contestacao')
    expect(cancelCauseOf('max_payment_retries_exceeded')).toBe('retentativas_esgotadas')
    expect(cancelCauseOf('pix_automatic_authorization_refused')).toBe('outro')
    expect(cancelCauseOf('Conta encerrada')).toBe('outro')
    const cancelled = normalizeAbacateEvent(event('subscription.cancelled', { subscription: subscription({ status: 'CANCELLED', cancelledDueTo: 'Cancelada pelo cliente no portal: x', cancelPolicy: 'NEXT_CYCLE' }) }))
    expect(cancelled).toMatchObject({ causa: 'portal_fim_ciclo', cancelaNoFimDoCiclo: true, subscriptionStatus: 'cancelada' })
  })

  it('checkout.*, evento desconhecido e apiVersion diferente de 2 → ignorado; corpo sem id/event → null', () => {
    expect(normalizeAbacateEvent(event('checkout.completed'))).toMatchObject({ tipo: 'ignorado' })
    expect(normalizeAbacateEvent(event('subscription.outra_coisa'))).toMatchObject({ tipo: 'ignorado' })
    expect(normalizeAbacateEvent(event('subscription.completed', {}, { apiVersion: 1 }))).toMatchObject({ tipo: 'ignorado', motivoIgnorado: 'Versão do webhook não suportada' })
    expect(normalizeAbacateEvent({ foo: 1 })).toBeNull()
    expect(normalizeAbacateEvent('x')).toBeNull()
  })

  it('metadata ausente no checkout (o gateway pode não ecoar): sem negócio, o vínculo fica para a intenção local', () => {
    const normalized = normalizeAbacateEvent(event('subscription.completed', { checkout: { id: 'bill_1', metadata: null } }))!
    expect(normalized).toMatchObject({ checkoutId: 'bill_1', metadata: null, negocio: null, quantidade: null })
  })
})
