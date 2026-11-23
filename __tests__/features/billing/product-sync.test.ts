import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlanDto } from '@/features/plans/types'
import { reconcileModeProducts, type ModeProducts, type PlanPayments } from '@/features/plans/utils/product-versions'
import { billingCollection, type BillingCollection } from '../../helpers/billing-models'

const mocks = vi.hoisted(() => ({
  doc: { planos: [] as unknown[], produtosVersao: 0 },
  subs: null as unknown as BillingCollection,
  ensure: vi.fn(),
  archive: vi.fn(async () => undefined),
  changePlan: vi.fn(async () => undefined),
  audit: vi.fn(),
  order: [] as string[],
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/db/models/BillingSubscription', () => ({ get BillingSubscription() { return mocks.subs } }))
vi.mock('@/lib/payments/resolve', () => ({
  requirePaymentGateway: async () => ({ gateway: { id: 'abacatepay', ensureProduct: mocks.ensure, archiveProduct: mocks.archive, changePlan: mocks.changePlan }, settings: { modo: 'teste' } }),
}))
vi.mock('@/lib/db/models/PlatformPlans', () => ({
  PLATFORM_PLANS_ID: 'global',
  PlatformPlans: {
    updateOne: async (filter: { produtosVersao: unknown }, update: { $set: Record<string, unknown> }, options: { arrayFilters: Array<{ 'p.id': string }> }) => {
      const expected = typeof filter.produtosVersao === 'number' ? filter.produtosVersao : 0
      if (mocks.doc.produtosVersao !== expected) return { modifiedCount: 0 }
      const planoId = options.arrayFilters[0]!['p.id']
      const plan = (mocks.doc.planos as Array<Record<string, unknown>>).find((item) => item.id === planoId)!
      plan.pagamentos = structuredClone(update.$set['planos.$[p].pagamentos'])
      mocks.doc.produtosVersao += 1
      return { modifiedCount: 1 }
    },
  },
}))
vi.mock('@/features/plans/services/plans-service', () => ({
  loadPlansWithProducts: async () => {
    const planos = structuredClone(mocks.doc.planos) as Array<PlanDto & { pagamentos?: PlanPayments }>
    return {
      catalog: { planos: planos.map((plan) => ({ ...plan, pagamentos: undefined })), limiares: { alerta: 80, critico: 95 }, textoBotaoAssinatura: 'Assinar', version: 1 },
      payments: new Map(planos.filter((plan) => plan.pagamentos).map((plan) => [plan.id, plan.pagamentos!])),
      produtosVersao: mocks.doc.produtosVersao,
    }
  },
}))

import { ensurePlanProduct, syncPlanProducts } from '@/features/billing/services/product-sync'

const now = new Date('2026-11-23T12:00:00Z')
const plan = (over: Partial<PlanDto> = {}): PlanDto => ({
  id: 'terra',
  nome: 'Terra',
  publico: '',
  precoMensal: 60,
  precoAnualMensal: 0,
  precoAnualTotal: 0,
  beneficios: [],
  destaque: false,
  padrao: false,
  ativo: true,
  ...over,
})
const actor = { userId: 'admin', authId: 'admin' }
const products = () => ((mocks.doc.planos[0] as { pagamentos: PlanPayments }).pagamentos.abacatepay!.teste as ModeProducts)

/** v1 (R$ 50) já no gateway; o plano salvo agora custa R$ 60 → v2 pendente. */
function seed() {
  const v1 = reconcileModeProducts(plan({ precoMensal: 50 }), null, now)
  v1.mensal = { ...v1.mensal!, productId: 'prod_v1', estado: 'sincronizado' }
  const v2 = reconcileModeProducts(plan(), v1, now)
  mocks.doc = { planos: [{ ...plan(), pagamentos: { abacatepay: { teste: v2 } } }], produtosVersao: 0 }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.order = []
  mocks.subs = billingCollection()
  seed()
  mocks.ensure.mockImplementation(async (spec: { externalId: string; precoCentavos: number }) => {
    mocks.order.push(`criar ${spec.externalId}`)
    return { productId: 'prod_v2', externalId: spec.externalId, precoCentavos: spec.precoCentavos, ciclo: 'mensal', ativo: true, nome: 'x' }
  })
  mocks.archive.mockImplementation(async (id: string) => {
    mocks.order.push(`arquivar ${id}`)
  })
  mocks.changePlan.mockImplementation(async (_s: string, productId: string) => {
    mocks.order.push(`trocar para ${productId}`)
  })
})

describe('sincronização dos produtos versionados (ZC-23, §4)', () => {
  it('pendente → sincronizado e, só depois, a versão anterior arquivada (o histórico guarda as duas)', async () => {
    const summary = await syncPlanProducts(actor)
    expect(summary).toEqual({ criados: 1, arquivados: 1, falhas: [] })
    expect(mocks.order).toEqual(['criar zaturno-terra-mensal-v2', 'arquivar prod_v1'])
    expect(products().mensal).toMatchObject({ versao: 2, productId: 'prod_v2', estado: 'sincronizado' })
    expect(products().historico[0]).toMatchObject({ versao: 1, productId: 'prod_v1', arquivadoEm: expect.any(String) })
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'PlanosPlataforma', acao: 'ARQUIVAR' }))
  })

  it('falha do gateway: a versão fica "falha" com o motivo e a anterior NÃO é arquivada', async () => {
    mocks.ensure.mockRejectedValueOnce(new Error('timeout'))
    const summary = await syncPlanProducts(actor)
    expect(summary.falhas).toEqual([{ planoId: 'terra', slot: 'mensal', motivo: 'timeout' }])
    expect(products().mensal).toMatchObject({ estado: 'falha', motivo: 'timeout' })
    expect(mocks.archive).not.toHaveBeenCalled()
  })

  it('troca pendente apontando para a versão a arquivar é refeita com a versão nova ANTES de arquivar', async () => {
    mocks.subs.docs.push({ _id: 'a00000000000000000000001', gateway: 'abacatepay', modo: 'teste', subscriptionId: 'subs_1', estado: 'ativa', quantidade: 1, trocaPendente: { productId: 'prod_v1', versao: 1 } })
    await syncPlanProducts(actor)
    expect(mocks.order).toEqual(['criar zaturno-terra-mensal-v2', 'trocar para prod_v2', 'arquivar prod_v1'])
    expect(mocks.subs.docs[0]!.trocaPendente).toMatchObject({ productId: 'prod_v2', versao: 2 })
  })

  it('checkout sob demanda: produto da versão vigente já sincronizado não chama o gateway', async () => {
    const ref = await ensurePlanProduct({ id: 'abacatepay', ensureProduct: mocks.ensure, archiveProduct: mocks.archive, changePlan: mocks.changePlan } as never, 'teste', 'terra', 'mensal', actor)
    expect(ref).toMatchObject({ productId: 'prod_v2', versao: 2 })
    mocks.ensure.mockClear()
    await ensurePlanProduct({ id: 'abacatepay', ensureProduct: mocks.ensure, archiveProduct: mocks.archive, changePlan: mocks.changePlan } as never, 'teste', 'terra', 'mensal', actor)
    expect(mocks.ensure).not.toHaveBeenCalled()
  })

  it('checkout sob demanda: gateway fora do ar → 503; ciclo sem preço → 400', async () => {
    mocks.ensure.mockRejectedValueOnce(new Error('timeout'))
    const gateway = { id: 'abacatepay', ensureProduct: mocks.ensure, archiveProduct: mocks.archive, changePlan: mocks.changePlan } as never
    await expect(ensurePlanProduct(gateway, 'teste', 'terra', 'mensal', actor)).rejects.toMatchObject({ status: 503 })
    await expect(ensurePlanProduct(gateway, 'teste', 'terra', 'anual', actor)).rejects.toMatchObject({ status: 400 })
  })
})
