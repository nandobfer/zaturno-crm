import { beforeEach, describe, expect, it, vi } from 'vitest'
import { billingCollection, type BillingCollection } from '../../helpers/billing-models'
import { IDS, makeCompany } from '../../helpers/auth'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { makeUser, vinculo } from '../../helpers/auth'

const COMPANY = IDS.companyA
const mocks = vi.hoisted(() => ({
  subs: null as unknown as BillingCollection,
  audit: vi.fn(),
  publish: vi.fn(async () => undefined),
  changePlan: vi.fn(async () => undefined),
  portal: vi.fn(async () => ({ url: 'https://portal.test/x' })),
  ensurePlanProduct: vi.fn(),
  planos: [] as unknown[],
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/db/models/BillingSubscription', () => ({ get BillingSubscription() { return mocks.subs } }))
vi.mock('@/lib/payments/resolve', () => ({ requirePaymentGateway: async () => ({ gateway: { id: 'abacatepay', changePlan: mocks.changePlan, createPortalLink: mocks.portal }, settings: { modo: 'teste' } }) }))
vi.mock('@/features/billing/services/product-sync', () => ({ ensurePlanProduct: mocks.ensurePlanProduct }))
vi.mock('@/features/billing/services/checkout-service', async () => {
  const { Types } = await import('mongoose')
  return {
    activePlanSubscription: async (companyId: string) =>
      mocks.subs.docs.find((doc) => String(doc.companyId) === String(new Types.ObjectId(companyId)) && doc.tipo === 'plano' && doc.vigente && ['ativa', 'em_retentativa'].includes(doc.estado as string)) ?? null,
  }
})
vi.mock('@/features/company-plan/services/company-plan-service', () => ({ getCompanyPlanContext: async () => ({ catalog: { planos: mocks.planos } }) }))
vi.mock('@/features/company-plan/services/plan-events', () => ({ publishCompanyBillingChanged: mocks.publish }))

import { changeSubscriptionPlan, createPortalLink, scheduleSeatsCancel, scheduleSubscriptionCancel, undoSeatsCancel, undoSubscriptionCancel } from '@/features/billing/services/subscription-service'
import { GatewayError } from '@/lib/payments/errors'

const ctx = buildCompanyContext(buildAuthContext(makeUser(['admin'], [vinculo(COMPANY)])), makeCompany(COMPANY))!
const actor = { userId: 'u1', authId: 'a1' }
const DEC = new Date('2026-12-05T15:00:00Z')
const JAN = new Date('2027-01-05T15:00:00Z')

const doc = (over: Record<string, unknown>) => ({
  companyId: COMPANY,
  gateway: 'abacatepay',
  modo: 'teste',
  tipo: 'plano',
  planoId: 'terra',
  planoNome: 'Terra',
  ciclo: 'mensal',
  quantidade: 1,
  estado: 'ativa',
  vigente: true,
  periodoFim: DEC,
  proximaCobranca: DEC,
  cancelamentoAgendadoPara: null,
  enviadoAoGatewayEm: null,
  trocaPendente: null,
  customerId: 'cust_1',
  checkoutId: 'bill_1',
  ...over,
})
const plan = (id: string, preco: number) => ({ id, nome: id[0]!.toUpperCase() + id.slice(1), publico: '', precoMensal: preco, precoAnualMensal: 0, precoAnualTotal: 0, beneficios: [], destaque: false, padrao: false, ativo: true })
const byId = (id: string) => mocks.subs.docs.find((item) => item._id === id)!

beforeEach(() => {
  vi.clearAllMocks()
  mocks.subs = billingCollection([], [
    doc({ _id: 'a00000000000000000000001', subscriptionId: 'subs_plan' }),
    doc({ _id: 'c00000000000000000000001', subscriptionId: 'subs_v1', tipo: 'vagas', vigente: false, quantidade: 2, periodoFim: JAN }),
    doc({ _id: 'c00000000000000000000002', subscriptionId: 'subs_v2', tipo: 'vagas', vigente: false, quantidade: 1, periodoFim: new Date('2026-11-28T15:00:00Z') }),
  ])
  mocks.planos = [plan('terra', 50), plan('sol', 90)]
  mocks.ensurePlanProduct.mockResolvedValue({ productId: 'prod_sol', versao: 3, precoCentavos: 9000 })
})

describe('cancelar a assinatura (ZC-23, §8.5)', () => {
  it('agenda o plano para o fim do período e as vagas junto (nunca depois do período já pago do bloco)', async () => {
    await scheduleSubscriptionCancel(ctx, actor)
    expect(byId('a00000000000000000000001').cancelamentoAgendadoPara).toEqual(DEC)
    expect(byId('c00000000000000000000001').cancelamentoAgendadoPara).toEqual(DEC)
    expect(byId('c00000000000000000000002').cancelamentoAgendadoPara).toEqual(new Date('2026-11-28T15:00:00Z'))
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Assinatura', acao: 'AGENDAR_CANCELAMENTO' }))
    expect(mocks.publish).toHaveBeenCalledWith(COMPANY)
  })

  it('"Manter assinatura" desfaz plano e vagas antes do envio; depois do envio → 409 CANCELLATION_ALREADY_SENT', async () => {
    await scheduleSubscriptionCancel(ctx, actor)
    await undoSubscriptionCancel(ctx, actor)
    expect(mocks.subs.docs.every((item) => item.cancelamentoAgendadoPara === null)).toBe(true)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'DESFAZER_CANCELAMENTO' }))
    await scheduleSubscriptionCancel(ctx, actor)
    byId('a00000000000000000000001').enviadoAoGatewayEm = new Date()
    await expect(undoSubscriptionCancel(ctx, actor)).rejects.toMatchObject({ status: 409, code: 'CANCELLATION_ALREADY_SENT' })
  })

  it('sem assinatura ativa → 409', async () => {
    mocks.subs.docs.forEach((item) => (item.estado = 'cancelada'))
    await expect(scheduleSubscriptionCancel(ctx, actor)).rejects.toMatchObject({ status: 409 })
  })
})

describe('reduzir vagas (ZC-23, §7.4)', () => {
  it('"Cancelar no fim do período" e "Manter vagas" por bloco; depois do envio, não desfaz', async () => {
    await scheduleSeatsCancel(ctx, 'c00000000000000000000001', actor)
    expect(byId('c00000000000000000000001').cancelamentoAgendadoPara).toEqual(JAN)
    expect(byId('a00000000000000000000001').cancelamentoAgendadoPara).toBeNull()
    await undoSeatsCancel(ctx, 'c00000000000000000000001', actor)
    expect(byId('c00000000000000000000001').cancelamentoAgendadoPara).toBeNull()
    await scheduleSeatsCancel(ctx, 'c00000000000000000000001', actor)
    byId('c00000000000000000000001').enviadoAoGatewayEm = new Date()
    await expect(undoSeatsCancel(ctx, 'c00000000000000000000001', actor)).rejects.toMatchObject({ code: 'CANCELLATION_ALREADY_SENT' })
  })

  it('bloco de outra empresa ou o plano no lugar de um bloco → 404', async () => {
    mocks.subs.docs.push(doc({ _id: 'e00000000000000000000001', companyId: IDS.companyB, tipo: 'vagas' }))
    await expect(scheduleSeatsCancel(ctx, 'e00000000000000000000001', actor)).rejects.toMatchObject({ status: 404 })
    await expect(scheduleSeatsCancel(ctx, 'a00000000000000000000001', actor)).rejects.toMatchObject({ status: 404 })
  })
})

describe('troca no mesmo ciclo (ZC-23, §8.3)', () => {
  it('change-plan com o produto da vers\u00e3o vigente e a troca agendada para a pr\u00f3xima cobran\u00e7a; uma nova substitui', async () => {
    await changeSubscriptionPlan(ctx, { planoId: 'sol' }, actor)
    expect(mocks.changePlan).toHaveBeenCalledWith('subs_plan', 'prod_sol', 1)
    expect(byId('a00000000000000000000001').trocaPendente).toMatchObject({ planoId: 'sol', versao: 3, vigenteEm: DEC })
    mocks.planos.push(plan('lua', 30))
    mocks.ensurePlanProduct.mockResolvedValue({ productId: 'prod_lua', versao: 1, precoCentavos: 3000 })
    await changeSubscriptionPlan(ctx, { planoId: 'lua' }, actor)
    expect(byId('a00000000000000000000001').trocaPendente).toMatchObject({ planoId: 'lua' })
  })

  it('recusa do gateway (m\u00ednimo de R$ 1,00) vira mensagem clara; plano igual sem troca pendente \u2192 409', async () => {
    mocks.changePlan.mockRejectedValueOnce(new GatewayError('rejected', { detalhe: 'New plan amount must be at least R$1.00' }))
    await expect(changeSubscriptionPlan(ctx, { planoId: 'sol' }, actor)).rejects.toMatchObject({ status: 400, message: 'O gateway recusou a troca: o novo plano precisa custar ao menos R$ 1,00.' })
    await expect(changeSubscriptionPlan(ctx, { planoId: 'terra' }, actor)).rejects.toMatchObject({ status: 409, code: 'PLAN_UNCHANGED' })
  })
})

describe('portal do cliente (ZC-23, \u00a78.6)', () => {
  it('gerado no clique, s\u00f3 para assinatura existente da empresa', async () => {
    expect(await createPortalLink(ctx, 'a00000000000000000000001')).toEqual({ url: 'https://portal.test/x' })
    expect(mocks.portal).toHaveBeenCalledWith('cust_1', 'bill_1')
    byId('a00000000000000000000001').estado = 'encerrada'
    await expect(createPortalLink(ctx, 'a00000000000000000000001')).rejects.toMatchObject({ status: 409 })
    await expect(createPortalLink(ctx, 'nao-e-id')).rejects.toMatchObject({ status: 404 })
  })
})
