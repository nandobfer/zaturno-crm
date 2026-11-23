import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { billingCollection, type BillingCollection } from '../../helpers/billing-models'
import { matchesFilter } from '../../helpers/mongo-filter'

const COMPANY = '65a000000000000000000001'
const mocks = vi.hoisted(() => ({
  companies: null as unknown as BillingCollection,
  subs: null as unknown as BillingCollection,
  write: vi.fn(async () => undefined),
  admin: vi.fn(async () => ({ sobreposto: false })),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Company', () => ({ get Company() { return mocks.companies } }))
vi.mock('@/lib/db/models/BillingSubscription', () => ({ get BillingSubscription() { return mocks.subs } }))
vi.mock('@/features/company-plan/services/company-plan-service', () => ({
  getCompanyPlanContext: async () => ({
    catalog: { planos: [{ id: 'lua', padrao: true, ativo: true }, { id: 'terra', ativo: true }] },
    resolved: { escolhidoId: 'terra', cobranca: 'mensal', plano: { id: 'terra' } },
  }),
  writeCompanyPlan: mocks.write,
  getCompanyPlanAdmin: mocks.admin,
}))

import { activeExtraSeats } from '@/features/billing/services/extra-seats'
import { applySubscribedPlan, endSubscribedPlan, followSubscription } from '@/features/billing/services/apply-plan'

const actor = { userId: 'admin', authId: 'admin' }
const NOV = new Date('2026-11-05T15:00:00Z')
const now = new Date('2026-11-20T12:00:00Z')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.companies = billingCollection([], [{ _id: COMPANY, planoSobreposto: false }])
  mocks.subs = billingCollection()
})

describe('plano aplicado pela cobrança (ZC-23)', () => {
  it('a contratação aplica o plano assinado pelo escritor único (desde = pagamento); com sobreposição, nada muda (D17)', async () => {
    expect(await applySubscribedPlan(COMPANY, { planoId: 'sol', ciclo: 'anual', desde: NOV }, 'Assinatura contratada')).toBe(true)
    expect(mocks.write).toHaveBeenCalledWith(COMPANY, { escolhidoId: 'sol', cobranca: 'anual', vigenteId: 'sol', desde: NOV, descontinuado: null }, expect.objectContaining({ vigenteId: 'terra' }), { userId: 'system', authId: 'system' }, { motivo: 'Assinatura contratada' })
    mocks.write.mockClear()
    mocks.companies.docs[0]!.planoSobreposto = true
    expect(await applySubscribedPlan(COMPANY, { planoId: 'sol', ciclo: 'anual', desde: NOV }, 'x')).toBe(false)
    expect(await endSubscribedPlan(COMPANY, now, 'Fim do período pago')).toBe(false)
    expect(mocks.write).not.toHaveBeenCalled()
  })

  it('fim da assinatura sem sobreposição: volta ao plano padrão com ciclo novo agora', async () => {
    await endSubscribedPlan(COMPANY, now, 'Fim do período pago')
    expect(mocks.write).toHaveBeenCalledWith(COMPANY, expect.objectContaining({ escolhidoId: null, vigenteId: 'lua', desde: now }), expect.anything(), expect.anything(), { motivo: 'Fim do período pago' })
  })

  it('"Seguir assinatura": tira a sobreposição e aplica o plano assinado (no período pago); sem assinatura, o padrão', async () => {
    mocks.companies.docs[0]!.planoSobreposto = true
    mocks.subs.docs.push({ _id: 'a00000000000000000000001', companyId: COMPANY, tipo: 'plano', vigente: true, estado: 'ativa', planoId: 'sol', ciclo: 'anual', periodoInicio: NOV })
    await followSubscription(COMPANY, actor, now)
    expect(mocks.write).toHaveBeenCalledWith(COMPANY, expect.objectContaining({ escolhidoId: 'sol', cobranca: 'anual', desde: NOV }), expect.anything(), actor, { motivo: 'Seguir assinatura', sobreposto: false })
    mocks.write.mockClear()
    mocks.subs.docs.length = 0
    await followSubscription(COMPANY, actor, now)
    expect(mocks.write).toHaveBeenCalledWith(COMPANY, expect.objectContaining({ escolhidoId: null, vigenteId: 'lua' }), expect.anything(), actor, expect.objectContaining({ sobreposto: false }))
  })

  it('"Seguir assinatura" sem sobreposição → 400; empresa inexistente → 404', async () => {
    await expect(followSubscription(COMPANY, actor, now)).rejects.toMatchObject({ status: 400 })
    await expect(followSubscription('65a0000000000000000000ff', actor, now)).rejects.toMatchObject({ status: 404 })
  })
})

describe('vagas ativas (ZC-23, §7.1)', () => {
  it('somam ativas, em retentativa e canceladas até o fim do acesso; pendente/encerrada/vencida não contam', async () => {
    const docs = [
      { companyId: new Types.ObjectId(COMPANY), tipo: 'vagas', estado: 'ativa', quantidade: 2 },
      { companyId: new Types.ObjectId(COMPANY), tipo: 'vagas', estado: 'em_retentativa', quantidade: 3 },
      { companyId: new Types.ObjectId(COMPANY), tipo: 'vagas', estado: 'cancelada', acessoAte: new Date('2026-12-01T00:00:00Z'), quantidade: 4 },
      { companyId: new Types.ObjectId(COMPANY), tipo: 'vagas', estado: 'cancelada', acessoAte: new Date('2026-11-01T00:00:00Z'), quantidade: 10 },
      { companyId: new Types.ObjectId(COMPANY), tipo: 'vagas', estado: 'encerrada', quantidade: 20 },
      { companyId: new Types.ObjectId(COMPANY), tipo: 'plano', estado: 'ativa', quantidade: 1 },
    ]
    mocks.subs = Object.assign(billingCollection(), {
      aggregate: async (pipeline: Array<{ $match?: Record<string, unknown> }>) => {
        const matched = docs.filter((doc) => matchesFilter(doc, pipeline[0]!.$match!))
        return matched.length ? [{ total: matched.reduce((sum, doc) => sum + doc.quantidade, 0) }] : []
      },
    })
    expect(await activeExtraSeats(COMPANY, now)).toBe(9)
    expect(await activeExtraSeats('nao-e-id', now)).toBe(0)
  })
})
