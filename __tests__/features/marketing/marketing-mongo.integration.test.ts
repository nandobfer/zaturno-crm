import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'

/**
 * Origem publicitária contra um MongoDB REAL: unicidade, retomada, concorrência e eliminação dependem do banco. Só roda
 * com `MONGODB_TEST_URI` (replica set, por causa da transação); usa um banco descartável e apaga-o ao final.
 */

const URI = process.env.MONGODB_TEST_URI
const NOW = new Date('2026-12-10T12:00:00Z')
const DAY = 86_400_000

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn() }))

import { Contact } from '@/lib/db/models/Contact'
import { Conversation } from '@/lib/db/models/Conversation'
import { Lead } from '@/lib/db/models/Lead'
import { MarketingInteraction } from '@/lib/db/models/MarketingInteraction'
import { Message } from '@/lib/db/models/Message'
import { marketingIndexPlan, marketingOriginMigration } from '@/lib/db/migrations/marketing-origin'
import { findLeadCreatedBy } from '@/features/funnel/services/lead-creation-service'
import { refreshLeadOrigin } from '@/features/marketing/services/journey-query'
import { eraseContactMarketing } from '@/features/marketing/services/privacy-service'
import type { CompanyContext } from '@/lib/auth/context'

const companyId = new Types.ObjectId()

const interaction = (leadId: Types.ObjectId, contactId: Types.ObjectId, day: number) => ({
  companyId, leadId, contactId, chave: `message:${String(new Types.ObjectId())}`, classificacao: 'anuncio_whatsapp', natureza: 'posterior', canal: 'whatsapp', fonte: 'meta', titulo: `Anúncio ${day}`,
  ocorridaEm: new Date(NOW.getTime() + day * 1000), recebidaEm: NOW, processadaEm: NOW, politicaVersao: 1, venceEm: new Date(NOW.getTime() + 300 * DAY), consentId: new Types.ObjectId(), bloqueadaEm: null,
  autorizacao: { manifestadaEm: NOW, validaAte: new Date(NOW.getTime() + 300 * DAY), politicaVersao: 1 },
})

async function seedLead(extra: Record<string, unknown> = {}) {
  const _id = new Types.ObjectId()
  await Lead.collection.insertOne({ _id, companyId, codigo: `L-${String(_id)}`, etapa: 'prospeccao', emAndamento: true, ...extra })
  return _id
}

describe.skipIf(!URI)('origem publicitária no MongoDB real', () => {
  beforeAll(async () => {
    await mongoose.connect(URI!, { dbName: `zc93_marketing_${Date.now()}_${process.pid}`, autoIndex: false })
    await marketingOriginMigration.run()
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  beforeEach(async () => {
    for (const model of [Lead, Message, Conversation, Contact, MarketingInteraction]) await model.collection.deleteMany({})
  })

  it('a migração cria os índices, repete sem erro e aceita um equivalente com outro nome', async () => {
    await Lead.collection.dropIndex('companyId_1_mensagemOrigemId_1')
    await Lead.collection.createIndex({ companyId: 1, mensagemOrigemId: 1 }, { name: 'outro_nome', unique: true, partialFilterExpression: { mensagemOrigemId: { $type: 'objectId' } } })
    await marketingOriginMigration.run()
    for (const { model, specs } of marketingIndexPlan()) {
      const keys = (await model.collection.listIndexes().toArray()).map((index) => JSON.stringify(index.key))
      for (const spec of specs) expect(keys).toContain(JSON.stringify(spec.key))
    }
  })

  it('uma mensagem cria um lead só, e a retomada volta a ele mesmo encerrado; outra empresa não o alcança', async () => {
    const mensagemOrigemId = new Types.ObjectId()
    const original = await seedLead({ mensagemOrigemId })
    await expect(seedLead({ mensagemOrigemId })).rejects.toMatchObject({ code: 11000 })
    await Lead.collection.updateOne({ _id: original }, { $set: { etapa: 'perdido', emAndamento: false } })
    await seedLead()
    expect(String((await findLeadCreatedBy(String(companyId), mensagemOrigemId))?._id)).toBe(String(original))
    expect(await findLeadCreatedBy(String(new Types.ObjectId()), mensagemOrigemId)).toBeNull()
  })

  it('recálculo que leu antes não sobrescreve a última origem mais recente', async () => {
    const contactId = new Types.ObjectId()
    const leadId = await seedLead({ contactId })
    await MarketingInteraction.create(interaction(leadId, contactId, 1))
    const newer = await MarketingInteraction.create(interaction(leadId, contactId, 2))
    await MarketingInteraction.collection.deleteOne({ _id: newer._id })

    // O primeiro recálculo lê a jornada e, antes de gravar, outro registra e resume a interação mais nova.
    const update = Lead.updateOne.bind(Lead)
    const spy = vi.spyOn(Lead, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof update>) =>
      (async () => {
        await MarketingInteraction.create(newer.toObject())
        await refreshLeadOrigin(String(companyId), leadId, { now: NOW })
        return update(...args)
      })()) as never)
    await refreshLeadOrigin(String(companyId), leadId, { now: NOW })
    spy.mockRestore()

    const lead = await Lead.findById(leadId).lean()
    expect(String(lead?.origemMarketing?.ultima?.interacaoId)).toBe(String(newer._id))
  })

  it('eliminar limpa a mensagem já concluída, a jornada e o resumo, sem apagar a conversa', async () => {
    const contactId = new Types.ObjectId()
    const conversationId = new Types.ObjectId()
    const messageId = new Types.ObjectId()
    await Contact.collection.insertOne({ _id: contactId, companyId, nome: 'Ana', celular: '41999990000' })
    await Conversation.collection.insertOne({ _id: conversationId, companyId, contactId })
    const leadId = await seedLead({ contactId })
    await MarketingInteraction.create(interaction(leadId, contactId, 1))
    await refreshLeadOrigin(String(companyId), leadId, { now: NOW })
    await Message.collection.insertOne({
      _id: messageId, companyId, conversationId, conteudo: { texto: 'Oi', origemAnuncio: { headline: 'Verão', sourceType: 'ad' } },
      marketing: { estado: 'feito', resolvida: true, leadId, criado: true, origem: { classificacao: 'anuncio_whatsapp', titulo: 'Verão', registravel: true }, evidencia: null, tentativas: 0 },
    })
    const ctx = { companyId: String(companyId), auth: { userId: String(new Types.ObjectId()), authId: 'a' }, can: () => true, scopedFilter: () => ({ companyId }) } as unknown as CompanyContext

    expect(await eraseContactMarketing(ctx, String(contactId), NOW)).toEqual({ interacoes: 1, evidencias: 0 })
    const message = await Message.collection.findOne({ _id: messageId })
    expect(JSON.stringify(message)).not.toContain('Verão')
    expect(message?.conteudo.texto).toBe('Oi')
    expect(await Conversation.collection.countDocuments({ _id: conversationId })).toBe(1)
    const lead = await Lead.findById(leadId).lean()
    expect(lead?.origemMarketing?.ultima ?? null).toBeNull()
  })
})
