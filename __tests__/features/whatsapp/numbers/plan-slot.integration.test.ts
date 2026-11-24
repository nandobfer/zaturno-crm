import mongoose, { Types } from 'mongoose'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { WhatsAppNumber } from '@/lib/db/models/WhatsAppNumber'
import { withNumberPlanSlot } from '@/features/whatsapp/numbers/plan-slot'

// O teto é fixo no teste; contagem, conflitos e rollback usam o Mongo real.
vi.mock('@/features/company-plan/services/plan-limits', () => ({
  assertCanAdd: vi.fn(async (companyId: string, _feature: string, n: number, { session }: { session: mongoose.ClientSession }) => {
    const used = await WhatsAppNumber.countDocuments({ companyId, ativo: true }, { session })
    if (used + n > 1) throw new Error('PLAN_LIMIT_REACHED')
  }),
}))

const uri = process.env.WHATSAPP_PLAN_SLOT_TEST_URI
describe.skipIf(!uri)('vaga de WhatsApp com MongoDB replica set', () => {
  const companyId = new Types.ObjectId()
  beforeAll(async () => {
    await mongoose.connect(uri!, { dbName: `whatsapp_plan_test_${companyId}` })
    await WhatsAppNumber.init()
  })
  afterAll(async () => {
    try { await mongoose.connection.dropDatabase() } finally { await mongoose.disconnect() }
  })

  it('ignora trava legada, desfaz escrita interrompida e não vende a última vaga duas vezes', async () => {
    await mongoose.connection.db!.collection('whatsapp_number_plan_locks').insertOne({ _id: companyId, owner: new Types.ObjectId(), desde: new Date(0) })
    const [a, b] = await WhatsAppNumber.collection.insertMany([1, 2].map((n) => ({ companyId, ativo: false, phoneNumberId: String(n) }))).then(({ insertedIds }) => [insertedIds[0], insertedIds[1]])
    const activate = (id: Types.ObjectId) => withNumberPlanSlot(String(companyId), (session) => WhatsAppNumber.collection.updateOne({ _id: id, companyId }, { $set: { ativo: true } }, { session }))
    await expect(withNumberPlanSlot(String(companyId), async (session) => {
      await WhatsAppNumber.collection.updateOne({ _id: a, companyId }, { $set: { ativo: true } }, { session })
      throw new Error('interrompida')
    })).rejects.toThrow('interrompida')
    expect(await WhatsAppNumber.countDocuments({ companyId, ativo: true })).toBe(0)
    const results = await Promise.allSettled([activate(a), activate(b)])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toEqual([{ status: 'rejected', reason: new Error('PLAN_LIMIT_REACHED') }])
    expect(await WhatsAppNumber.countDocuments({ companyId, ativo: true })).toBe(1)
  })
})
