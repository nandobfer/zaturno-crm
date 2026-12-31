import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

type Doc = Record<string, unknown> & { _id: Types.ObjectId }
const mocks = vi.hoisted(() => ({ docs: [] as unknown[], fact: vi.fn(), accepted: vi.fn(), beforeUpdate: null as (() => void) | null }))
const matches = vi.hoisted(() => (doc: Record<string, unknown>, where: Record<string, unknown>) =>
  Object.entries(where).every(([field, value]) => (value && typeof value === 'object' && '$ne' in value ? (doc[field] ?? null) !== null : String(doc[field] ?? null) === String(value))))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn() }) }))
vi.mock('@/lib/analytics/metrics', () => ({ observeMetaAcceptance: mocks.accepted, observeMetaFact: mocks.fact }))
vi.mock('@/features/marketing/conversions/services/meta-dispatch', () => ({ mergeDispatches: vi.fn() }))
vi.mock('@/features/marketing/conversions/services/occurrence-service', () => ({ closePendingDeliveries: vi.fn() }))
vi.mock('@/lib/db/models/MarketingConversion', () => {
  const rows = () => mocks.docs as Doc[]
  return {
    MarketingConversion: {
      find: (where: object) => ({ lean: async () => rows().filter((doc) => matches(doc, where as never)).map((doc) => ({ ...doc })) }),
      findOne: (where: object) => ({ lean: async () => { const doc = rows().find((item) => matches(item, where as never)); return doc ? { ...doc } : null } }),
      updateOne: async (where: object, change: { $set?: object }) => {
        const hook = mocks.beforeUpdate
        mocks.beforeUpdate = null
        hook?.()
        const doc = rows().find((item) => matches(item, where as never))
        if (doc) Object.assign(doc, change.$set)
        return { matchedCount: doc ? 1 : 0 }
      },
    },
  }
})

import { countAcceptance, countConclusion } from '@/features/marketing/conversions/services/meta-fact'
import { mergeConversions } from '@/features/marketing/conversions/services/occurrence-merge'

/** Contagem do resultado comercial depois de mesclas (ZC-100): sempre na ocorrência que ficou. */

const companyId = new Types.ObjectId()
const [a, b, c, leadA, leadB, leadC] = Array.from({ length: 6 }, () => new Types.ObjectId())
const day = (value: number) => new Date(Date.UTC(2026, 11, value))
const conversion = (_id: Types.ObjectId, leadId: Types.ObjectId, ocorridaEm: Date) => ({ _id, companyId, leadId, identidade: `venda:${String(leadId)}`, acontecimento: 'venda', referencia: null, appointmentId: null, vigente: true, consolidadaEm: null, ocorridaEm, metaContadaEm: null, metaAceitaEm: null })
const totals = () => [mocks.fact.mock.calls.length, mocks.accepted.mock.calls.length]
const recover = () => countConclusion(companyId, a, 'incerto', day(20), null)
async function confirm(id: Types.ObjectId) {
  await countConclusion(companyId, id, 'aceito', day(10), null)
  await countAcceptance(companyId, id)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.beforeUpdate = null
  mocks.docs = [conversion(a, leadA, day(20)), conversion(b, leadB, day(10)), conversion(c, leadC, day(5))]
})

describe('contagem e mescla', () => {
  it('interrupção, mescla, recuperação e conferência: um marco e um aceite', async () => {
    await mergeConversions(String(companyId), leadA, leadB)
    expect((mocks.docs as Doc[])[0]!.consolidadaEm).toEqual(b)
    await recover()
    await confirm(b)
    expect(totals()).toEqual([1, 1])
    expect(mocks.fact.mock.calls[0]![0]).toBe('incerto')
  })

  it('duas mesclas seguidas: o marco segue até a última', async () => {
    await mergeConversions(String(companyId), leadA, leadB)
    await mergeConversions(String(companyId), leadB, leadC)
    await recover()
    await confirm(c)
    expect(totals()).toEqual([1, 1])
  })

  it('recuperação antes da mescla: o marcador vai junto', async () => {
    await recover()
    await mergeConversions(String(companyId), leadA, leadB)
    await confirm(b)
    expect(totals()).toEqual([1, 1])
  })

  it('mescla que conclui no meio da contagem: ela segue para a que ficou', async () => {
    mocks.beforeUpdate = () => Object.assign((mocks.docs as Doc[])[0]!, { consolidadaEm: b, vigente: false })
    await recover()
    expect((mocks.docs as Doc[]).map((doc) => Boolean(doc.metaContadaEm))).toEqual([false, true, false])
    await confirm(b)
    expect(totals()).toEqual([1, 1])
  })
})
