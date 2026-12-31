import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ docs: [] as Record<string, unknown>[] }))
vi.mock('@/lib/db/models/MarketingMetaDispatch', () => ({
  MarketingMetaDispatch: {
    find: ({ conversionIds }: { conversionIds: unknown }) => {
      const wanted = ((conversionIds as { $in?: unknown[] }).$in ?? [conversionIds]).map(String)
      return { lean: async () => mocks.docs.filter((doc) => (doc.conversionIds as unknown[]).some((id) => wanted.includes(String(id)))) }
    },
    create: async ([doc]: Record<string, unknown>[]) => mocks.docs.push({ _id: new Types.ObjectId(), ...doc }),
    updateOne: async (where: Record<string, unknown>, change: { $set: object }) => {
      const states = where.situacao as string | { $in: string[] } | undefined
      const doc = mocks.docs.find((item) => (!where._id || item._id === where._id) && (!where.token || item.token === where.token) && (!states || (typeof states === 'string' ? item.situacao === states : states.$in.includes(item.situacao as string))))
      if (doc) Object.assign(doc, change.$set)
      return { matchedCount: doc ? 1 : 0 }
    },
    deleteMany: async ({ _id }: { _id: { $in: unknown[] } }) => { mocks.docs = mocks.docs.filter((doc) => !_id.$in.includes(doc._id)) },
  },
}))

import { beginDispatch, mergeDispatches, settleDispatch } from '@/features/marketing/conversions/services/meta-dispatch'

/** Um resultado sai por uma rota Meta só (ZC-99): Meta Ads e Meta Ads — WhatsApp dividem a mesma reserva. */

const companyId = new Types.ObjectId()
const now = new Date('2026-12-31T12:00:00Z')
const begin = (canal: string, conversionId: Types.ObjectId, token: string, revisao = 1) => beginDispatch({ companyId, conversionId, revisao, deliveryId: new Types.ObjectId(), canal, token, now })

beforeEach(() => {
  mocks.docs = []
})

describe.each([['meta_web', 'meta_whatsapp'], ['meta_whatsapp', 'meta_web']])('%s primeiro, depois %s', (first, second) => {
  it('em andamento espera; aceito ou incerto impede', async () => {
    const sale = new Types.ObjectId()
    expect(await begin(first, sale, 't1')).toEqual({ ok: true })
    expect(await begin(second, sale, 't2')).toEqual({ ok: false, aguardar: true })
    await settleDispatch(companyId, 't1', 'incerta', now)
    expect(await begin(second, sale, 't2')).toEqual({ ok: false, impedimento: 'resultado_incerto' })
    await settleDispatch(companyId, 't1', 'aceita', now)
    expect(await begin(second, sale, 't2')).toEqual({ ok: false, impedimento: 'ja_transmitido' })
    // Venda reaberta e reconvertida: outra revisão do mesmo resultado.
    expect(await begin(second, sale, 't2', 2)).toEqual({ ok: false, impedimento: 'revisao_transmitida' })
  })

  it('recusado libera a outra rota', async () => {
    const sale = new Types.ObjectId()
    await begin(first, sale, 't1')
    await settleDispatch(companyId, 't1', 'livre', now)
    expect(await begin(second, sale, 't2')).toEqual({ ok: true })
    expect(mocks.docs).toHaveLength(1)
    expect(mocks.docs[0]).toMatchObject({ canal: second, token: 't2' })
  })

  it('leads mesclados: o aceite de um impede o envio do outro', async () => {
    const [loser, winner] = [new Types.ObjectId(), new Types.ObjectId()]
    await begin(first, loser, 't1')
    await settleDispatch(companyId, 't1', 'aceita', now)
    await mergeDispatches(companyId, loser, winner)
    expect(await begin(second, winner, 't2')).toEqual({ ok: false, impedimento: 'ja_transmitido' })
  })
})
