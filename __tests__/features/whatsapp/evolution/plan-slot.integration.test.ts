import mongoose, { Types } from 'mongoose'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

/**
 * Limite de instâncias de WhatsApp Web contra MongoDB real (ZC-47): a trava genérica `withTotalPlanSlot` na coleção das
 * instâncias, a contagem real de `countTotalFeature` (`ativo: true, removidaEm: null`, com a sessão da transação) e o
 * teto do plano. Só o plano em vigor é fixo no teste (limite 1). Roda com `WHATSAPP_PLAN_SLOT_TEST_URI` (replica set).
 */

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/company-plan/services/company-plan-service', () => ({
  getCompanyPlanContext: vi.fn(async () => ({
    resolved: { plano: { nome: 'Plano teste', beneficios: [{ feature: 'instancias_whatsapp_web', valor: 1 }] }, desde: new Date(0), descontinuadoAte: null },
  })),
}))

import { WhatsAppWebHistorySync, WhatsAppWebInstance } from '@/lib/db/models/WhatsAppWebInstance'
import { withTotalPlanSlot } from '@/features/company-plan/services/plan-slot'
import { countTotalFeature } from '@/features/company-plan/services/plan-limits'
import { WHATSAPP_WEB_PLAN_LOCKS } from '@/features/whatsapp/evolution/constants'

const uri = process.env.WHATSAPP_PLAN_SLOT_TEST_URI
describe.skipIf(!uri)('vaga de instância de WhatsApp Web com MongoDB replica set', () => {
  const companyId = new Types.ObjectId()
  const instance = (over: Record<string, unknown>) => {
    const _id = new Types.ObjectId()
    return { _id, companyId, rotulo: 'Comercial', evolutionName: `zt_${String(_id)}`, ativo: false, removidaEm: null, state: 'close', ...over }
  }

  beforeAll(async () => {
    await mongoose.connect(uri!, { dbName: `whatsapp_web_plan_test_${companyId}` })
    await WhatsAppWebInstance.init()
    await WhatsAppWebHistorySync.init()
  })
  afterAll(async () => {
    try { await mongoose.connection.dropDatabase() } finally { await mongoose.disconnect() }
  })

  it('desativada e removida não contam; reativações simultâneas no teto: só uma vence; criação acima do teto é recusada', async () => {
    const [a, b] = [instance({}), instance({})]
    await WhatsAppWebInstance.collection.insertMany([a, b, instance({ ativo: true, removidaEm: new Date() }), instance({ ativo: false })])
    expect(await countTotalFeature(String(companyId), 'instancias_whatsapp_web')).toBe(0)

    const activate = (id: Types.ObjectId) =>
      withTotalPlanSlot(String(companyId), 'instancias_whatsapp_web', WHATSAPP_WEB_PLAN_LOCKS, (session) =>
        WhatsAppWebInstance.collection.updateOne({ _id: id, companyId }, { $set: { ativo: true } }, { session }))
    const results = await Promise.allSettled([activate(a._id), activate(b._id)])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.find((result) => result.status === 'rejected') as PromiseRejectedResult
    expect(rejected.reason).toMatchObject({ status: 409, code: 'PLAN_LIMIT_REACHED' })
    expect(await countTotalFeature(String(companyId), 'instancias_whatsapp_web')).toBe(1)

    await expect(
      withTotalPlanSlot(String(companyId), 'instancias_whatsapp_web', WHATSAPP_WEB_PLAN_LOCKS, (session) =>
        WhatsAppWebInstance.collection.insertOne(instance({ ativo: true }), { session })),
    ).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    expect(await WhatsAppWebInstance.countDocuments({ companyId })).toBe(4)
    expect(await mongoose.connection.db!.collection(WHATSAPP_WEB_PLAN_LOCKS).countDocuments({ _id: companyId })).toBe(1)
  })

  it('sincronização do histórico: duas tarefas ativas da mesma instância são barradas; concluída não impede uma nova', async () => {
    const instanceId = new Types.ObjectId()
    const create = () => WhatsAppWebHistorySync.create({ companyId, instanceId, status: 'pendente' })
    const results = await Promise.allSettled([create(), create()])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect((results.find((result) => result.status === 'rejected') as PromiseRejectedResult).reason).toMatchObject({ code: 11000 })
    await WhatsAppWebHistorySync.updateMany({ companyId, instanceId }, { $set: { status: 'concluida' } })
    await expect(create()).resolves.toBeTruthy()
  })
})
