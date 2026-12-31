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

vi.mock('@/features/marketing/services/settings-service', async (original) => ({ ...(await original<object>()), isCollectionEnabled: async () => true }))

import { Contact } from '@/lib/db/models/Contact'
import { Conversation } from '@/lib/db/models/Conversation'
import { Lead } from '@/lib/db/models/Lead'
import { LeadEvent } from '@/lib/db/models/LeadEvent'
import { MarketingConsent } from '@/lib/db/models/MarketingConsent'
import { MarketingEvidence } from '@/lib/db/models/MarketingEvidence'
import { MarketingInteraction } from '@/lib/db/models/MarketingInteraction'
import { Message } from '@/lib/db/models/Message'
import { marketingIndexPlan, marketingOriginMigration } from '@/lib/db/migrations/marketing-origin'
import { findLeadCreatedBy } from '@/features/funnel/services/lead-creation-service'
import { attachContactLeadToClient } from '@/features/funnel/services/lead-link-service'
import { recoverPendingOrigins, settleOpportunity } from '@/features/marketing/services/recovery-service'
import { refreshLeadOrigin } from '@/features/marketing/services/journey-query'
import { eraseContactMarketing } from '@/features/marketing/services/privacy-service'
import type { CompanyContext } from '@/lib/auth/context'

const companyId = new Types.ObjectId()

const interaction = (leadId: Types.ObjectId, contactId: Types.ObjectId, day: number) => ({
  companyId, leadId, contactId, chave: `message:${String(new Types.ObjectId())}`, classificacao: 'anuncio_whatsapp', natureza: 'posterior', canal: 'whatsapp', fonte: 'meta', titulo: `Anúncio ${day}`,
  ocorridaEm: new Date(NOW.getTime() + day * 1000), recebidaEm: NOW, processadaEm: NOW, politicaVersao: 1, venceEm: new Date(NOW.getTime() + 300 * DAY), consentId: new Types.ObjectId(), bloqueadaEm: null,
  autorizacao: { manifestadaEm: NOW, validaAte: new Date(NOW.getTime() + 300 * DAY), politicaVersao: 1 },
})

async function seedLead({ _id = new Types.ObjectId(), ...extra }: Record<string, unknown> & { _id?: Types.ObjectId } = {}) {
  await Lead.collection.insertOne({ _id, companyId, codigo: `L-${String(_id)}`, etapa: 'prospeccao', emAndamento: true, ...extra })
  return _id
}

const adminCtx = () => ({ companyId: String(companyId), auth: { userId: String(new Types.ObjectId()), authId: 'a' }, can: () => true, scopedFilter: () => ({ companyId }) }) as unknown as CompanyContext

/** Contato autorizado com uma mensagem de anúncio ainda por associar. */
async function seedPending(marketing: Record<string, unknown>) {
  const contactId = new Types.ObjectId()
  const conversationId = new Types.ObjectId()
  const messageId = new Types.ObjectId()
  await Contact.collection.insertOne({ _id: contactId, companyId, nome: 'Ana', celular: '41999990000' })
  await Conversation.collection.insertOne({ _id: conversationId, companyId, contactId })
  await MarketingConsent.create({
    companyId, contactId, finalidade: 'atribuicao', estado: 'autorizada', fonte: 'whatsapp', textoVersao: 1, evidenciaRef: 'conversa', manifestadaEm: new Date(NOW.getTime() - DAY), registradaEm: NOW,
    registradaPor: 'a', politicaVersao: 0, validaAte: new Date(NOW.getTime() + 300 * DAY),
  })
  await Message.collection.insertOne({
    _id: messageId, companyId, conversationId, enviadaEm: NOW, recebidaEm: NOW, conteudo: { texto: 'Oi' },
    marketing: { estado: 'pendente', resolvida: false, leadId: null, criado: false, origem: { classificacao: 'anuncio_whatsapp', titulo: 'Verão', registravel: true }, evidencia: { v: 'cifrado' }, tentativas: 0, ...marketing },
  })
  return { contactId, messageId }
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
    for (const model of [Lead, LeadEvent, Message, Conversation, Contact, MarketingConsent, MarketingEvidence, MarketingInteraction]) await model.collection.deleteMany({})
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

    expect(await eraseContactMarketing(ctx, String(contactId), NOW)).toEqual({ interacoes: 1, evidencias: 0, conversoes: 0 })
    const message = await Message.collection.findOne({ _id: messageId })
    expect(JSON.stringify(message)).not.toContain('Verão')
    expect(message?.conteudo.texto).toBe('Oi')
    expect(await Conversation.collection.countDocuments({ _id: conversationId })).toBe(1)
    const lead = await Lead.findById(leadId).lean()
    expect(lead?.origemMarketing?.ultima ?? null).toBeNull()
  })

  it('mescla entre a escolha do lead e a gravação do vínculo: a retomada leva a interação ao sobrevivente', async () => {
    const { contactId, messageId } = await seedPending({})
    const clientId = new Types.ObjectId()
    const contact = { _id: contactId, clientId: null, filialId: null, optOutEm: null }
    const a = await seedLead({ contactId, clientId: null, respondeuEm: NOW })
    const b = await seedLead({ clientId, etapa: 'venda_quente', respondeuEm: NOW })
    const update = Message.updateOne.bind(Message)
    const spy = vi.spyOn(Message, 'updateOne')
      // Vínculo: a mescla conclui antes dele. Conclusão: o processo cai.
      .mockImplementationOnce(((...args: Parameters<typeof update>) =>
        (async () => {
          await attachContactLeadToClient(adminCtx(), { contactId, targetContactId: contactId, client: { _id: clientId, filialId: null }, converter: false })
          return update(...args)
        })()) as never)
      .mockImplementationOnce((() => Promise.reject(new Error('queda'))) as never)
    await expect(settleOpportunity((await Message.findById(messageId).lean()) as never, contact as never, { skip: false })).rejects.toThrow('queda')
    spy.mockRestore()
    expect(await Lead.exists({ _id: a })).toBeNull()

    await settleOpportunity((await Message.findById(messageId).lean()) as never, { ...contact, clientId } as never, { skip: false })
    expect(await recoverPendingOrigins(new Date(NOW.getTime() + 600_000))).toEqual({ concluidas: 1, pendentes: 0 })
    const saved = await MarketingInteraction.find({ companyId }).lean()
    expect(saved.map((item) => String(item.leadId))).toEqual([String(b)])
    expect(String((await Lead.findById(b).lean())?.origemMarketing?.ultima?.interacaoId)).toBe(String(saved[0]!._id))
  })

  it('duas mesclas do mesmo lead com destinos diferentes: só uma vale, e a retomada encontra um único sobrevivente', async () => {
    const a = new Types.ObjectId()
    const { contactId, messageId } = await seedPending({ leadId: a })
    const [clientB, clientC] = [new Types.ObjectId(), new Types.ObjectId()]
    await seedLead({ _id: a, contactId, clientId: null, respondeuEm: NOW })
    const b = await seedLead({ clientId: clientB, etapa: 'venda_quente', respondeuEm: NOW })
    const c = await seedLead({ clientId: clientC, etapa: 'venda_quente', respondeuEm: NOW })
    await LeadEvent.collection.insertOne({ companyId, leadId: a, tipo: 'criacao' })
    const attach = (clientId: Types.ObjectId) => attachContactLeadToClient(adminCtx(), { contactId, targetContactId: contactId, client: { _id: clientId, filialId: null }, converter: false })

    // A mescla com C já leu A; antes da transação dela, a mescla com B conclui.
    const find = Lead.findOne.bind(Lead)
    const spy = vi.spyOn(Lead, 'findOne')
      .mockImplementationOnce(((...args: Parameters<typeof find>) => find(...args)) as never)
      .mockImplementationOnce(((...args: Parameters<typeof find>) => ({
        lean: async () => {
          const lead = await find(...args).lean()
          await attach(clientB)
          return lead
        },
      })) as never)
    await expect(attach(clientC)).rejects.toMatchObject({ status: 409, code: 'ALREADY_LINKED' })
    spy.mockRestore()

    expect((await Lead.find({ leadsAbsorvidos: a }).lean()).map((lead) => String(lead._id))).toEqual([String(b)])
    expect(await LeadEvent.countDocuments({ leadId: c })).toBe(0)
    // A entrada grava o id antigo só agora; a retomada chega ao sobrevivente.
    await Message.collection.updateOne({ _id: messageId }, { $set: { 'marketing.leadId': a } })
    await settleOpportunity((await Message.findById(messageId).lean()) as never, { _id: contactId, clientId: clientB, filialId: null, optOutEm: null } as never, { skip: false })
    await recoverPendingOrigins(new Date(NOW.getTime() + 600_000))
    expect((await MarketingInteraction.find({ companyId }).lean()).map((item) => String(item.leadId))).toEqual([String(b)])
  })

  it('eliminação entre a leitura e a escrita da autorização: a associação não recria interação nem evidência', async () => {
    const leadId = await seedLead()
    const { contactId } = await seedPending({ resolvida: true, leadId })
    const update = MarketingConsent.updateOne.bind(MarketingConsent)
    const spy = vi.spyOn(MarketingConsent, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof update>) =>
      (async () => {
        await eraseContactMarketing(adminCtx(), String(contactId), NOW)
        return update(...args)
      })()) as never)
    await recoverPendingOrigins(new Date(NOW.getTime() + 600_000))
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
    expect(await MarketingInteraction.countDocuments({})).toBe(0)
    expect(await MarketingEvidence.countDocuments({})).toBe(0)
    expect((await MarketingConsent.findOne({ contactId }).lean())?.estado).toBe('revogada')
  })
})
