import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ deliveries: [] as Record<string, unknown>[], dispatches: [] as Record<string, unknown>[], current: 2, update: vi.fn(), wake: vi.fn(), attempt: vi.fn(), audit: vi.fn(), resolve: vi.fn(), open: vi.fn(), accepted: vi.fn(), fact: vi.fn(), marks: {} as Record<string, unknown> }))
const same = (a: unknown, b: unknown) => String(a) === String(b)
vi.mock('@/lib/db/transaction', () => ({ inTransaction: (run: (session: unknown) => unknown) => run(undefined) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/analytics/metrics', () => ({ observeMetaAcceptance: mocks.accepted, observeMetaFact: mocks.fact }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn() }) }))
vi.mock('@/lib/db/models/MarketingConversion', () => ({ MarketingConversion: { updateOne: async (where: object, change: { $set: object }) => { const mark = Object.keys(where).at(-1)!; const matchedCount = mocks.marks[mark] ? 0 : 1; Object.assign(mocks.marks, change.$set); return { matchedCount } }, findOne: () => ({ lean: async () => ({ revisao: mocks.current }) }) } }))
vi.mock('@/lib/db/models/MarketingMetaWhatsAppConnection', () => ({ MarketingMetaWhatsAppConnection: { find: () => ({ lean: async () => [] }) } }))
vi.mock('@/lib/db/models/MarketingMetaDispatch', () => ({
  MarketingMetaDispatch: {
    find: () => ({ lean: async () => mocks.dispatches.filter((item) => item.situacao === 'incerta') }),
    exists: async (where: { conversionIds: unknown; deliveryId: unknown }) => mocks.dispatches.find((item) => same(item.deliveryId, where.deliveryId) && (item.conversionIds as unknown[]).some((id) => same(id, where.conversionIds))) ?? null,
  },
}))
vi.mock('@/lib/db/models/MarketingConversionDelivery', () => {
  type Where = { $or: Array<{ _id?: { $in: unknown[] }; conversionId?: unknown; revisao?: number }> }
  const matches = (row: Record<string, unknown>, where: Where['$or'][number]) => (where._id ? where._id.$in.some((id) => same(id, row._id)) : same(where.conversionId, row.conversionId) && where.revisao === row.revisao)
  const query = (rows: unknown[]) => { const chain = { sort: () => chain, lean: async () => rows }; return chain }
  return {
    MarketingConversionDelivery: {
      find: (where: Where) => query(mocks.deliveries.filter((row) => where.$or.some((item) => matches(row, item)))),
      findOne: ({ _id }: { _id: unknown }) => ({ lean: async () => mocks.deliveries.find((row) => same(row._id, _id)) ?? null }),
      updateOne: mocks.update,
      updateMany: mocks.wake,
    },
  }
})
vi.mock('@/features/marketing/services/events', () => ({ publishLeadOrigin: vi.fn() }))
vi.mock('@/features/marketing/services/policy-service', () => ({ getRetentionPolicy: async () => ({}) }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/connection-service', () => ({ findConnection: vi.fn() }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/delivery-case', () => ({ loadDeliveryCase: vi.fn() }))
vi.mock('@/features/marketing/conversions/destinations/meta-web/connection-service', () => ({ findConnection: vi.fn() }))
vi.mock('@/features/marketing/conversions/destinations/meta-web/delivery-case', () => ({ loadWebCase: vi.fn() }))
vi.mock('@/features/marketing/conversions/services/availability', () => ({ marketingAvailability: vi.fn() }))
vi.mock('@/features/marketing/conversions/services/conversion-evidence', () => ({ openManagedConversion: mocks.open }))
vi.mock('@/features/marketing/conversions/services/conversion-query', () => ({ findVisibleConversion: vi.fn(), getLeadConversion: async () => ({ id: 'v1' }) }))
vi.mock('@/features/marketing/conversions/services/conversion-simulator', () => ({ recordAttempt: mocks.attempt }))
vi.mock('@/features/marketing/conversions/services/meta-dispatch', () => ({ resolveUncertain: mocks.resolve }))

import { loadDestinations } from '@/features/marketing/conversions/services/conversion-destinations'
import { resolveMetaDelivery } from '@/features/marketing/conversions/services/meta-delivery-actions'

/** Conferência de um envio incerto (ZC-100): alcança a versão corrigida e vale só para a tentativa mostrada. */

const [companyId, conversionId, oldId, newId, connectionId] = Array.from({ length: 5 }, () => new Types.ObjectId())
const ocorridaEm = new Date('2026-12-30T00:00:00Z')
const ctx = { companyId: String(companyId), auth: { userId: 'u1', authId: 'a1' } } as never
const row = (_id: Types.ObjectId, revisao: number, situacao: string, impedimentos: string[] = []) => ({ _id, companyId, conversionId, revisao, conexaoId: connectionId, eventoMeta: 'Purchase', modo: 'transmissao', situacao, impedimentos, motivo: null, transmitidaEm: null, marketing: { tentativas: 1 } })
const resolve = (recebido: boolean, tentativa = 't1', id = oldId) => resolveMetaDelivery(ctx, 'l1', String(conversionId), String(id), { recebido, tentativa })
const saved = () => mocks.update.mock.calls.at(-1)![1].$set

beforeEach(() => {
  vi.clearAllMocks()
  mocks.current = 2
  mocks.marks = {}
  mocks.deliveries = [row(oldId, 1, 'substituido'), row(newId, 2, 'bloqueado', ['resultado_incerto'])]
  mocks.dispatches = [{ deliveryId: oldId, conversionIds: [conversionId], token: 't1', situacao: 'incerta', revisao: 1 }]
  mocks.resolve.mockImplementation(async (_company: unknown, _delivery: unknown, token: string) => token === 't1')
  mocks.open.mockImplementation(async () => ({ lead: { _id: new Types.ObjectId() }, conversion: { _id: conversionId, companyId, revisao: 2, ocorridaEm } }))
})

describe('venda corrigida com envio incerto', () => {
  it('a tentativa original aparece junto da versão atual, com a identidade para conferir', async () => {
    const found = (await loadDestinations([{ _id: conversionId, companyId, revisao: 2 }])).get(String(conversionId))!
    expect(found.map((item) => [item.id, item.conferencia, item.versaoAnterior])).toEqual(expect.arrayContaining([[String(oldId), 't1', true], [String(newId), null, false]]))
    expect(found).toHaveLength(2)
    expect(found.find((item) => item.versaoAnterior)!.podeReprocessar).toBe(false)
  })

  it('não recebida: a anterior encerra sem voltar para a fila e a atual é reavaliada', async () => {
    await resolve(false)
    expect(saved()).toMatchObject({ situacao: 'substituido' })
    expect(mocks.accepted).not.toHaveBeenCalled()
    expect(mocks.wake.mock.calls[0]![0]).toMatchObject({ companyId, conversionId, revisao: 2, situacao: 'bloqueado', impedimentos: 'resultado_incerto' })
    expect(mocks.wake.mock.calls[0]![1].$set).toMatchObject({ situacao: 'pendente', 'marketing.estado': 'pendente' })
  })

  it('recebida: a anterior fica aceita', async () => {
    await resolve(true)
    expect(saved()).toMatchObject({ situacao: 'aceito' })
  })

  it('recebida sem conclusão contada: o marco entra no total antes do aceite, e nada conta duas vezes', async () => {
    await resolve(true)
    expect(mocks.fact.mock.calls).toEqual([['aceito', ocorridaEm, null]])
    expect(mocks.accepted).toHaveBeenCalledTimes(1)
    expect(mocks.fact.mock.invocationCallOrder[0]).toBeLessThan(mocks.accepted.mock.invocationCallOrder[0]!)
    await resolve(true)
    expect(mocks.fact).toHaveBeenCalledTimes(1)
    expect(mocks.accepted).toHaveBeenCalledTimes(1)
  })

  it('interrupção já contada como incerta: a conferência só soma o aceite', async () => {
    mocks.marks = { metaContadaEm: ocorridaEm }
    await resolve(true)
    expect(mocks.fact).not.toHaveBeenCalled()
    expect(mocks.accepted).toHaveBeenCalledTimes(1)
  })
})

describe('tentativa conferida', () => {
  it('na versão atual, não recebida volta para a fila', async () => {
    mocks.current = 1
    await resolve(false)
    expect(saved()).toMatchObject({ situacao: 'pendente', 'marketing.estado': 'pendente' })
  })

  it('resposta sobre uma tentativa antiga não libera a seguinte', async () => {
    await expect(resolve(false, 't0')).rejects.toMatchObject({ status: 409, code: 'META_DELIVERY_NOT_UNCERTAIN' })
    expect([mocks.update, mocks.wake, mocks.attempt, mocks.audit].map((mock) => mock.mock.calls.length)).toEqual([0, 0, 0, 0])
  })

  it('envio sem reserva deste resultado não é encontrado', async () => {
    await expect(resolve(true, 't1', newId)).rejects.toMatchObject({ status: 404 })
    expect(mocks.resolve).not.toHaveBeenCalled()
  })
})
