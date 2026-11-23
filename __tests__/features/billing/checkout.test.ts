import { beforeEach, describe, expect, it, vi } from 'vitest'
import { billingCollection, type BillingCollection } from '../../helpers/billing-models'
import { IDS, makeCompany, makeUser, vinculo } from '../../helpers/auth'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'

const COMPANY = IDS.companyA
const mocks = vi.hoisted(() => ({
  intents: null as unknown as BillingCollection,
  subs: null as unknown as BillingCollection,
  hasData: vi.fn(async () => true),
  customer: vi.fn(async () => 'cust_1'),
  product: vi.fn(),
  create: vi.fn(),
  del: vi.fn(async () => undefined),
  getCheckout: vi.fn(),
  publish: vi.fn(async () => undefined),
  planos: [] as unknown[],
  resolved: { plano: null as unknown, cobranca: 'mensal', descontinuadoAte: null as string | null },
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/BillingCheckoutIntent', () => ({ get BillingCheckoutIntent() { return mocks.intents } }))
vi.mock('@/lib/db/models/BillingSubscription', () => ({ get BillingSubscription() { return mocks.subs } }))
vi.mock('@/lib/payments/resolve', () => ({
  requirePaymentGateway: async () => ({
    gateway: { id: 'abacatepay', createSubscriptionCheckout: mocks.create, deleteSubscriptionCheckout: mocks.del, getSubscriptionCheckout: mocks.getCheckout },
    settings: { modo: 'teste' },
  }),
}))
vi.mock('@/features/billing/services/billing-data', () => ({ hasBillingData: mocks.hasData, ensureCompanyCustomer: mocks.customer }))
vi.mock('@/features/billing/services/product-sync', () => ({ ensurePlanProduct: mocks.product }))
vi.mock('@/features/company-plan/services/company-plan-service', () => ({ getCompanyPlanContext: async () => ({ catalog: { planos: mocks.planos }, resolved: mocks.resolved }) }))
vi.mock('@/features/company-plan/services/plan-events', () => ({ publishCompanyBillingChanged: mocks.publish }))

import { getCheckoutReturn, startPlanCheckout, startSeatsCheckout } from '@/features/billing/services/checkout-service'

const ctx = buildCompanyContext(buildAuthContext(makeUser(['admin'], [vinculo(COMPANY)])), makeCompany(COMPANY, { slug: 'acme' }))!
const actor = { userId: 'u1', authId: 'a1' }
const ORIGIN = 'https://crm.test'
const plan = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  nome: id[0]!.toUpperCase() + id.slice(1),
  publico: '',
  precoMensal: 50,
  precoAnualMensal: 45,
  precoAnualTotal: 540,
  beneficios: [{ rotulo: 'vaga', feature: 'vaga_adicional', valor: 20 }],
  destaque: false,
  padrao: false,
  ativo: true,
  ...over,
})

let checkoutSeq = 0
beforeEach(() => {
  vi.clearAllMocks()
  mocks.intents = billingCollection()
  mocks.subs = billingCollection()
  mocks.planos = [plan('lua', { precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0, padrao: true }), plan('terra'), plan('sol', { precoMensal: 90 })]
  mocks.resolved = { plano: mocks.planos[0], cobranca: 'mensal', descontinuadoAte: null }
  mocks.hasData.mockResolvedValue(true)
  mocks.product.mockImplementation(async (_g: unknown, _m: unknown, planoId: string, slot: string) => ({ productId: `prod_${planoId}_${slot}`, versao: 2, precoCentavos: slot === 'vaga' ? 2000 : planoId === 'sol' ? 9000 : 5000 }))
  mocks.create.mockImplementation(async () => {
    checkoutSeq += 1
    return { checkoutId: `bill_${checkoutSeq}`, url: `https://pay.test/bill_${checkoutSeq}`, status: 'pendente' }
  })
})

describe('checkout do plano (ZC-23, §6)', () => {
  it('caminho feliz: cliente, produto da vers\u00e3o vigente, checkout com 1 item, externalId com a inten\u00e7\u00e3o (R2) e retorno no Meu plano', async () => {
    const result = await startPlanCheckout(ctx, { planoId: 'terra', ciclo: 'mensal', precoCentavos: 5000 }, actor, ORIGIN)
    const intent = mocks.intents.docs[0]!
    expect(result).toEqual({ url: expect.stringMatching(/^https:\/\/pay\.test\/bill_/), intencaoId: intent._id })
    const input = mocks.create.mock.calls[0]![0]
    expect(input).toMatchObject({ productId: 'prod_terra_mensal', quantidade: 1, customerId: 'cust_1', externalId: `zaturno-${COMPANY}-plano-terra-mensal-v2-${intent._id}` })
    expect(input.metadata).toMatchObject({ tipo: 'plano', companyId: COMPANY, planoId: 'terra', cobranca: 'mensal', versao: 2, intencaoId: intent._id })
    expect(input.completionUrl).toBe(`${ORIGIN}/acme/meu-plano?pagamento=retorno&intencao=${intent._id}`)
    expect(intent).toMatchObject({ estado: 'pendente', externalId: input.externalId, checkoutId: expect.stringMatching(/^bill_/) })
  })

  it('o mesmo clique pendente reaproveita a URL; um diferente exclui o checkout antigo e substitui a inten\u00e7\u00e3o', async () => {
    const first = await startPlanCheckout(ctx, { planoId: 'terra', ciclo: 'mensal' }, actor, ORIGIN)
    expect(await startPlanCheckout(ctx, { planoId: 'terra', ciclo: 'mensal' }, actor, ORIGIN)).toEqual(first)
    expect(mocks.create).toHaveBeenCalledTimes(1)
    await startPlanCheckout(ctx, { planoId: 'sol', ciclo: 'mensal' }, actor, ORIGIN)
    expect(mocks.del).toHaveBeenCalledWith(mocks.intents.docs[0]!.checkoutId)
    expect(mocks.intents.docs.map((doc) => doc.estado)).toEqual(['substituida', 'pendente'])
  })

  it('pre\u00e7o mudou desde a escolha \u2192 409 PLAN_PRICE_CHANGED com o pre\u00e7o novo, sem criar checkout', async () => {
    await expect(startPlanCheckout(ctx, { planoId: 'terra', ciclo: 'mensal', precoCentavos: 4000 }, actor, ORIGIN)).rejects.toMatchObject({
      status: 409,
      code: 'PLAN_PRICE_CHANGED',
      message: 'O pre\u00e7o deste plano mudou para R$ 50,00.',
      details: { precoCentavos: 5000 },
    })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('sem dados de cobran\u00e7a \u2192 409 BILLING_DATA_REQUIRED; gr\u00e1tis, inexistente ou plano em vigor \u2192 recusa', async () => {
    mocks.hasData.mockResolvedValue(false)
    await expect(startPlanCheckout(ctx, { planoId: 'terra', ciclo: 'mensal' }, actor, ORIGIN)).rejects.toMatchObject({ code: 'BILLING_DATA_REQUIRED' })
    mocks.hasData.mockResolvedValue(true)
    await expect(startPlanCheckout(ctx, { planoId: 'lua', ciclo: 'mensal' }, actor, ORIGIN)).rejects.toMatchObject({ status: 400, code: 'INVALID_PLAN' })
    await expect(startPlanCheckout(ctx, { planoId: 'nada', ciclo: 'mensal' }, actor, ORIGIN)).rejects.toMatchObject({ code: 'INVALID_PLAN' })
    mocks.resolved = { plano: mocks.planos[1], cobranca: 'mensal', descontinuadoAte: null }
    await expect(startPlanCheckout(ctx, { planoId: 'terra', ciclo: 'mensal' }, actor, ORIGIN)).rejects.toMatchObject({ code: 'PLAN_UNCHANGED' })
  })

  it('assinante no mesmo ciclo \u2192 409 PLAN_CHANGE_REQUIRED; em outro ciclo segue com a assinatura a substituir', async () => {
    mocks.subs.docs.push({ _id: 'a00000000000000000000009', companyId: COMPANY, tipo: 'plano', vigente: true, estado: 'ativa', ciclo: 'mensal', planoId: 'terra' })
    await expect(startPlanCheckout(ctx, { planoId: 'sol', ciclo: 'mensal' }, actor, ORIGIN)).rejects.toMatchObject({ code: 'PLAN_CHANGE_REQUIRED' })
    await startPlanCheckout(ctx, { planoId: 'terra', ciclo: 'anual' }, actor, ORIGIN)
    expect(String(mocks.intents.docs[0]!.substituiAssinaturaId)).toBe('a00000000000000000000009')
  })

  it('gateway fora do ar: 503 com a mensagem do checkout e a inten\u00e7\u00e3o fica como falha (nada \u00f3rf\u00e3o pendente)', async () => {
    mocks.create.mockRejectedValueOnce(new Error('timeout'))
    await expect(startPlanCheckout(ctx, { planoId: 'terra', ciclo: 'mensal' }, actor, ORIGIN)).rejects.toMatchObject({
      status: 503,
      message: 'N\u00e3o foi poss\u00edvel iniciar o pagamento agora. Tente novamente em instantes.',
    })
    expect(mocks.intents.docs.map((doc) => doc.estado)).toEqual(['falha'])
  })
})

describe('compra de vagas (ZC-23, \u00a77.2 e \u00a77.3)', () => {
  beforeEach(() => {
    mocks.resolved = { plano: mocks.planos[1], cobranca: 'mensal', descontinuadoAte: null }
  })

  it('bloco com quantity = N, pre\u00e7o da vaga do plano em vigor e externalId com a inten\u00e7\u00e3o', async () => {
    await startSeatsCheckout(ctx, { quantidade: 5, precoCentavos: 2000 }, actor, ORIGIN)
    const intent = mocks.intents.docs[0]!
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ productId: 'prod_terra_vaga', quantidade: 5, externalId: `zaturno-${COMPANY}-vagas-${intent._id}`, metadata: expect.objectContaining({ tipo: 'vagas', vagas: 5 }) })
    expect(intent).toMatchObject({ tipo: 'vagas', quantidade: 5 })
  })

  it('uma compra pendente \u00e9 substitu\u00edda (nunca empilhada)', async () => {
    await startSeatsCheckout(ctx, { quantidade: 2 }, actor, ORIGIN)
    await startSeatsCheckout(ctx, { quantidade: 3 }, actor, ORIGIN)
    expect(mocks.intents.docs.map((doc) => [doc.quantidade, doc.estado])).toEqual([[2, 'substituida'], [3, 'pendente']])
  })

  it('plano sem pre\u00e7o de vaga ou descontinuado \u2192 409 SEATS_UNAVAILABLE', async () => {
    mocks.resolved = { plano: plan('terra', { beneficios: [] }), cobranca: 'mensal', descontinuadoAte: null }
    mocks.planos = [plan('terra', { beneficios: [] })]
    await expect(startSeatsCheckout(ctx, { quantidade: 1 }, actor, ORIGIN)).rejects.toMatchObject({ code: 'SEATS_UNAVAILABLE' })
    mocks.planos = [plan('terra')]
    mocks.resolved = { plano: mocks.planos[0], cobranca: 'mensal', descontinuadoAte: '2026-12-01T00:00:00Z' }
    await expect(startSeatsCheckout(ctx, { quantidade: 1 }, actor, ORIGIN)).rejects.toMatchObject({ code: 'SEATS_UNAVAILABLE' })
  })
})

describe('retorno do checkout (ZC-23, \u00a76.9)', () => {
  it('nunca ativa nada: conclu\u00edda \u2192 ativada; pago sem webhook \u2192 processando; n\u00e3o pago \u2192 n\u00e3o conclu\u00eddo com a mesma URL', async () => {
    const { intencaoId } = await startPlanCheckout(ctx, { planoId: 'terra', ciclo: 'mensal' }, actor, ORIGIN)
    mocks.getCheckout.mockResolvedValueOnce({ status: 'pago' })
    expect(await getCheckoutReturn(ctx, intencaoId)).toEqual({ status: 'processando', tipo: 'plano', url: null })
    mocks.getCheckout.mockResolvedValueOnce({ status: 'pendente' })
    expect(await getCheckoutReturn(ctx, intencaoId)).toMatchObject({ status: 'nao_concluido', url: expect.stringMatching(/^https:\/\/pay\.test/) })
    mocks.intents.docs[0]!.estado = 'concluida'
    expect((await getCheckoutReturn(ctx, intencaoId)).status).toBe('ativada')
    expect(mocks.subs.create).not.toHaveBeenCalled()
  })

  it('inten\u00e7\u00e3o de outra empresa ou id inv\u00e1lido \u2192 404', async () => {
    mocks.intents.docs.push({ _id: 'e00000000000000000000001', companyId: IDS.companyB, estado: 'pendente' })
    await expect(getCheckoutReturn(ctx, 'e00000000000000000000001')).rejects.toMatchObject({ status: 404 })
    await expect(getCheckoutReturn(ctx, 'x')).rejects.toMatchObject({ status: 404 })
  })
})
