import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'

/**
 * Meta Ads — WhatsApp (ZC-100) contra um MongoDB REAL, com a Meta simulada: do fato ao envio único, disputa pela reserva,
 * retomada e eliminação. Só roda com `MONGODB_TEST_URI` (replica set); usa um banco descartável e apaga-o ao final.
 */

const URI = process.env.MONGODB_TEST_URI
const MINUTE = 60_000
const DAY = 86_400_000
const BASE = Date.now() - 120 * MINUTE
const at = (minute: number) => new Date(BASE + minute * MINUTE)

const mocks = vi.hoisted(() => ({ send: vi.fn(), get: vi.fn() }))
vi.mock('@/lib/crypto/secretBox', () => ({ decryptSecret: (box: { valor: string }) => box.valor }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: vi.fn(), publishToChannels: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({ ...(await original<object>()), marketingPlanAvailability: async () => ({ available: true, reason: null }) }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/graph-client', () => ({ sendMetaEvent: mocks.send, metaGet: mocks.get }))

import { Contact } from '@/lib/db/models/Contact'
import { Conversation } from '@/lib/db/models/Conversation'
import { Lead } from '@/lib/db/models/Lead'
import { MarketingConsent } from '@/lib/db/models/MarketingConsent'
import { MarketingConversion } from '@/lib/db/models/MarketingConversion'
import { MarketingConversionDelivery } from '@/lib/db/models/MarketingConversionDelivery'
import { MarketingConversionEvidence } from '@/lib/db/models/MarketingConversionEvidence'
import { MarketingEventVersion } from '@/lib/db/models/MarketingEventVersion'
import { MarketingEvidence } from '@/lib/db/models/MarketingEvidence'
import { MarketingInteraction } from '@/lib/db/models/MarketingInteraction'
import { MarketingMetaDeparture } from '@/lib/db/models/MarketingMetaDeparture'
import { MarketingMetaDispatch } from '@/lib/db/models/MarketingMetaDispatch'
import { MarketingMetaWhatsAppConnection } from '@/lib/db/models/MarketingMetaWhatsAppConnection'
import { MarketingSettings } from '@/lib/db/models/MarketingSettings'
import { Message } from '@/lib/db/models/Message'
import { WhatsAppNumber } from '@/lib/db/models/WhatsAppNumber'
import { marketingConversionsMigration } from '@/lib/db/migrations/marketing-conversions'
import { marketingMetaWhatsAppMigration, metaWhatsAppIndexPlan } from '@/lib/db/migrations/marketing-meta-whatsapp'
import { recordLeadEvent, type LeadEventInput } from '@/features/funnel/services/lead-access'
import { wakeMetaDeliveries } from '@/features/marketing/conversions/destinations/meta-whatsapp/enqueue'
import { runConversionsRoutine } from '@/features/marketing/conversions/services/conversion-processor'
import { closeConversions, deleteConversions } from '@/features/marketing/conversions/services/conversion-privacy'
import { loadDestinations } from '@/features/marketing/conversions/services/conversion-destinations'
import * as transactions from '@/lib/db/transaction'
import { mergeConversions } from '@/features/marketing/conversions/services/occurrence-merge'
import { awaitDepartures } from '@/features/marketing/conversions/services/meta-departure'
import { countAcceptance, countConclusion } from '@/features/marketing/conversions/services/meta-fact'
import { pauseConnection, saveConnection } from '@/features/marketing/conversions/destinations/meta-whatsapp/connection-service'
import { beginDispatch, resolveUncertain } from '@/features/marketing/conversions/services/meta-dispatch'

const companyId = new Types.ObjectId()
const id = () => new Types.ObjectId()
type Seed = Awaited<ReturnType<typeof seed>>

/** Anúncio, conversa, autorizações, eventos e vínculo ativo de uma oportunidade. */
async function seed(modo: 'transmissao' | 'simulacao' = 'transmissao') {
  const ids = { contactId: id(), conversationId: id(), numberId: id(), leadId: id(), interactionId: id(), messageId: id(), sale: id(), column: id(), connectionId: id() }
  await Contact.collection.insertOne({ _id: ids.contactId, companyId, nome: 'Ana', celular: '41999990000', clientId: null } as never)
  await Conversation.collection.insertOne({ _id: ids.conversationId, companyId, contactId: ids.contactId, whatsappNumberId: ids.numberId } as never)
  await Message.collection.insertOne({ _id: ids.messageId, companyId, conversationId: ids.conversationId, direcao: 'entrada', enviadaEm: at(-4) } as never)
  await WhatsAppNumber.collection.insertOne({ _id: ids.numberId, companyId, nome: 'Vendas', wabaId: 'w1', phoneNumberId: 'p1', ativo: true } as never)
  await Lead.collection.insertOne({ _id: ids.leadId, companyId, codigo: String(ids.leadId), etapa: 'lead', emAndamento: true, contactId: ids.contactId, clientId: null } as never)
  for (const finalidade of ['atribuicao', 'compartilhamento']) {
    await MarketingConsent.create({ companyId, contactId: ids.contactId, finalidade, estado: 'autorizada', fonte: 'whatsapp', textoVersao: 1, evidenciaRef: 'conversa', manifestadaEm: at(-10), registradaEm: at(-10), registradaPor: 'a', politicaVersao: 0, validaAte: new Date(BASE + 300 * DAY) })
  }
  const terms = { politicaVersao: 0, venceEm: new Date(BASE + 60 * DAY) }
  await MarketingInteraction.collection.insertOne({
    _id: ids.interactionId, companyId, leadId: ids.leadId, contactId: ids.contactId, conversationId: ids.conversationId, whatsappNumberId: ids.numberId, classificacao: 'anuncio_whatsapp', natureza: 'aquisicao', ocorridaEm: at(-5), bloqueadaEm: null, ...terms,
    autorizacao: { manifestadaEm: at(-10), validaAte: new Date(BASE + 300 * DAY), politicaVersao: 0 },
  } as never)
  await MarketingEvidence.collection.insertOne({ _id: id(), companyId, interactionId: ids.interactionId, recebidaEm: at(-5), ...terms, dados: { valor: JSON.stringify({ ctwaClid: 'Clique==', sourceId: '900', wabaId: 'w1', phoneNumberId: 'p1' }) } } as never)
  await MarketingEventVersion.create({ companyId, definitionId: ids.sale, versao: 1, nome: 'Venda', acontecimento: 'venda', referencia: null, ativo: true, inicio: at(0), fim: null, autor: 'a' })
  await MarketingEventVersion.create({ companyId, definitionId: ids.column, versao: 1, nome: 'Qualificado', acontecimento: 'entrada_coluna', referencia: 'qualificado', ativo: true, inicio: at(0), fim: null, autor: 'a' })
  await MarketingMetaWhatsAppConnection.collection.insertOne({
    _id: ids.connectionId, companyId, nome: 'Matriz', whatsappNumberId: ids.numberId, wabaId: 'w1', contaAnuncios: '55555', datasetId: '77777', credencial: { valor: 'token' }, credencialEm: at(0), modo, ativadaEm: modo === 'transmissao' ? at(0) : null, atencao: null,
    verificacao: { em: at(0), aprovada: true, itens: [] }, ultimoTeste: null, usadaEm: null, revisao: 1, createdBy: 'a', updatedBy: 'a', createdAt: at(0), updatedAt: at(0),
    mapeamentos: [{ eventoMeta: 'Purchase', definitionId: ids.sale, desde: at(0), ate: null }, { eventoMeta: 'QualifiedLead', definitionId: ids.column, desde: at(0), ate: null }],
  } as never)
  return ids
}

const event = ({ leadId }: Seed, minute: number, extra: Partial<LeadEventInput>) => recordLeadEvent({ companyId: String(companyId), leadId, tipo: 'etapa', de: 'lead', para: 'qualificado', caminho: 'arrastar', userId: null, em: at(minute), ...extra } as LeadEventInput)
const sale = (valor: number) => ({ para: 'convertido', venda: { quoteId: id(), valor, moeda: 'BRL' } }) as Partial<LeadEventInput>
const later = (minutes: number) => new Date(Date.now() + minutes * MINUTE)

async function prove(seeded: Seed) {
  for (const conversion of await MarketingConversion.find({ companyId, vigente: true }).lean()) {
    await MarketingConversionEvidence.updateOne(
      { companyId, conversionId: conversion._id, revisao: conversion.revisao },
      { $set: { canal: 'whatsapp', contactId: seeded.contactId, conversationId: seeded.conversationId, messageId: seeded.messageId, interactionId: seeded.interactionId, confirmadaPor: 'a', confirmadaEm: new Date(), ocorridaEm: conversion.ocorridaEm, politicaVersao: 0, venceEm: new Date(BASE + 60 * DAY) } },
      { upsert: true },
    )
    await wakeMetaDeliveries(companyId, [conversion._id], new Date(0))
  }
}
const meta = () => MarketingConversionDelivery.find({ companyId, conexaoId: { $ne: null } }).sort({ criadaEm: 1, _id: 1 }).lean()

describe.skipIf(!URI)('Meta Ads — WhatsApp no MongoDB real', () => {
  beforeAll(async () => {
    await mongoose.connect(URI!, { dbName: `zc100_meta_${Date.now()}_${process.pid}`, autoIndex: false })
    await marketingConversionsMigration.run()
    await marketingMetaWhatsAppMigration.run()
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  beforeEach(async () => {
    for (const model of Object.values(mongoose.models)) await model.collection.deleteMany({})
    await MarketingSettings.create({ companyId, ativo: true, ativadoEm: at(-60), finalidades: ['atribuicao', 'compartilhamento'], textos: [], versao: 1 })
    mocks.send.mockReset()
    mocks.send.mockResolvedValue({ ok: true, data: { events_received: 1 } })
    mocks.get.mockResolvedValue({ ok: true, data: { id: '900', account_id: '55555' } })
  })

  const departureExpiry = async () => (await MarketingMetaDeparture.collection.listIndexes().toArray()).filter((index) => JSON.stringify(index.key) === '{"ate":1}').map((index) => index.expireAfterSeconds)

  it('a migração cria os índices e repete sem erro', async () => {
    await marketingMetaWhatsAppMigration.run()
    for (const { model, specs } of metaWhatsAppIndexPlan()) {
      const keys = (await model.collection.listIndexes().toArray()).map((index) => JSON.stringify(index.key))
      for (const spec of specs) expect(keys).toContain(JSON.stringify(spec.key))
    }
    expect(await departureExpiry()).toEqual([60])
  })

  it('índice legado no vencimento da saída ganha a expiração, com dois processos no boot', async () => {
    await MarketingMetaDeparture.collection.dropIndex('ate_1')
    await MarketingMetaDeparture.collection.createIndex({ ate: 1 })
    const drop = vi.spyOn(MarketingMetaDeparture.collection, 'dropIndex')
    await Promise.all([marketingMetaWhatsAppMigration.run(), marketingMetaWhatsAppMigration.run()])
    expect(drop).not.toHaveBeenCalled()
    drop.mockRestore()
    expect(await departureExpiry()).toEqual([60])
  })

  it('qualificação e compra: esperam a comprovação e saem uma única vez cada', async () => {
    const seeded = await seed()
    await event(seeded, 1, {})
    await event(seeded, 2, { de: 'qualificado', ...sale(1250.9) })
    await runConversionsRoutine()
    expect((await meta()).map((item) => item.situacao)).toEqual(['aguardando', 'aguardando'])
    expect(mocks.send).not.toHaveBeenCalled()
    await prove(seeded)
    await runConversionsRoutine()
    await prove(seeded)
    await runConversionsRoutine(later(5))
    expect((await meta()).map((item) => item.situacao)).toEqual(['aceito', 'aceito'])
    const events = mocks.send.mock.calls.map((call) => call[2])
    expect(events.map((item) => item.event_name).sort()).toEqual(['Purchase', 'QualifiedLead'])
    const purchase = events.find((item) => item.event_name === 'Purchase')
    expect(purchase).toMatchObject({ event_time: Math.floor(at(2).getTime() / 1000), user_data: { whatsapp_business_account_id: 'w1', ctwa_clid: 'Clique==' }, custom_data: { value: 1250.9, currency: 'BRL' } })
  })

  it('venda reaberta e reconvertida depois do aceite não é enviada de novo', async () => {
    const seeded = await seed()
    await event(seeded, 1, sale(100))
    await runConversionsRoutine()
    await prove(seeded)
    await runConversionsRoutine()
    await event(seeded, 2, { tipo: 'reabertura', de: 'convertido', para: 'lead' })
    await event(seeded, 3, sale(250))
    await runConversionsRoutine()
    await prove(seeded)
    await runConversionsRoutine(later(5))
    expect(mocks.send).toHaveBeenCalledTimes(1)
    expect((await meta()).at(-1)).toMatchObject({ revisao: 3, situacao: 'bloqueado', impedimentos: ['revisao_transmitida'] })
  })

  it('desligar o compartilhamento com a intenção gravada impede a chamada', async () => {
    const seeded = await seed()
    await event(seeded, 1, sale(100))
    await runConversionsRoutine()
    await prove(seeded)
    // A leitura do anúncio é a última etapa antes da checagem final: a mudança entra enquanto ela corre.
    mocks.get.mockImplementation(async () => {
      await MarketingSettings.updateOne({ companyId }, { $set: { finalidades: ['atribuicao'] } })
      return { ok: true, data: { id: '900', account_id: '55555' } }
    })
    await runConversionsRoutine(later(5))
    expect(mocks.send).not.toHaveBeenCalled()
    expect((await meta())[0]!.impedimentos).toContain('compartilhamento_desabilitado')
    expect(await MarketingMetaDispatch.findOne({ companyId }).lean()).toMatchObject({ situacao: 'livre' })
  })

  it.each([
    ['pausa', () => MarketingMetaWhatsAppConnection.updateOne({ companyId }, { $set: { modo: 'pausado' }, $inc: { revisao: 1 } })],
    ['desligamento', () => MarketingSettings.updateOne({ companyId }, { $set: { finalidades: ['atribuicao'] } })],
  ])('%s concluído com a gravação da saída em espera: nada é enviado', async (_name, change) => {
    const seeded = await seed()
    await event(seeded, 1, sale(100))
    await runConversionsRoutine()
    await prove(seeded)
    const original = MarketingConsent.updateOne.bind(MarketingConsent)
    let writes = 0
    // Cada autorização é escrita ao reservar (2) e na saída: a mudança conclui antes da terceira escrita.
    const spy = vi.spyOn(MarketingConsent, 'updateOne').mockImplementation(((...args: Parameters<typeof original>) => {
      writes += 1
      return writes === 3 ? change().then(() => original(...args)) : original(...args)
    }) as never)
    await runConversionsRoutine(later(5))
    spy.mockRestore()
    expect(writes).toBeGreaterThanOrEqual(3)
    expect(mocks.send).not.toHaveBeenCalled()
    expect((await meta())[0]!.transmitidaEm).toBeNull()
    expect(await MarketingMetaDispatch.findOne({ companyId }).lean()).toMatchObject({ situacao: 'livre' })
  })

  it('revogação logo depois da comprovação, com a ocorrência ainda pendente, apaga a comprovação', async () => {
    const seeded = await seed()
    const consent = await MarketingConsent.findOne({ companyId, finalidade: 'atribuicao' }).lean()
    await MarketingInteraction.updateOne({ _id: seeded.interactionId }, { $set: { consentId: consent!._id } })
    const conversionId = id()
    await MarketingConversion.collection.insertOne({ _id: conversionId, companyId, leadId: seeded.leadId, autorizacoes: [], vigente: true, situacao: 'pendente', revisao: 1, ocorridaEm: at(1) } as never)
    await prove(seeded)
    expect(await MarketingConversionEvidence.countDocuments({ companyId, conversionId })).toBe(1)
    await closeConversions(String(companyId), [consent!._id], 'autorizacao_encerrada')
    expect(await MarketingConversionEvidence.countDocuments({ companyId })).toBe(0)
  })

  it('envio incerto de uma venda corrigida: conferir a tentativa certa libera a versão atual', async () => {
    const seeded = await seed()
    await event(seeded, 1, sale(100))
    await runConversionsRoutine()
    await prove(seeded)
    mocks.send.mockResolvedValueOnce({ ok: false, falha: 'ambiguo', esperarMs: null })
    await runConversionsRoutine(later(5))
    const uncertain = await MarketingMetaDispatch.findOne({ companyId }).lean()
    expect(uncertain).toMatchObject({ situacao: 'incerta' })
    await event(seeded, 2, { tipo: 'reabertura', de: 'convertido', para: 'lead' })
    await event(seeded, 3, sale(250))
    const [conversion] = await MarketingConversion.find({ companyId, vigente: true }).lean()
    const [destination] = (await loadDestinations([conversion!])).get(String(conversion!._id)) ?? []
    expect(destination).toMatchObject({ conferencia: uncertain!.token, versaoAnterior: true })
    expect(await resolveUncertain(companyId, uncertain!.deliveryId, 'outra', false, new Date())).toBe(false)
    expect(await resolveUncertain(companyId, uncertain!.deliveryId, uncertain!.token, false, new Date())).toBe(true)
  })

  it('duas rotas Meta disputando o mesmo fato: só uma reserva', async () => {
    const conversionId = id()
    const request = (canal: string) => ({ companyId, conversionId, revisao: 1, deliveryId: id(), canal, token: String(id()), now: new Date() })
    const results = await Promise.allSettled([beginDispatch(request('meta_whatsapp')), beginDispatch(request('meta_site'))])
    expect(results.filter((item) => item.status === 'fulfilled' && item.value.ok)).toHaveLength(1)
    expect(await MarketingMetaDispatch.countDocuments({ companyId })).toBe(1)
  })

  it('processo interrompido na chamada: vira incerto e não repete', async () => {
    const seeded = await seed()
    await event(seeded, 1, sale(100))
    await runConversionsRoutine()
    const [delivery] = await meta()
    await MarketingMetaDispatch.create({ companyId, conversionIds: [delivery!.conversionId], situacao: 'transmitindo', revisao: 1, deliveryId: delivery!._id, canal: 'meta_whatsapp', token: 't', iniciadaEm: at(0), concluidaEm: null })
    await prove(seeded)
    await runConversionsRoutine(later(5))
    expect((await meta())[0]).toMatchObject({ situacao: 'incerto', motivo: 'interrompido' })
    expect((await MarketingConversion.findOne({ _id: delivery!.conversionId }).lean())!.metaContadaEm).toBeInstanceOf(Date)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('pausa com a chamada já autorizada: espera o fim dela', async () => {
    const seeded = await seed()
    await event(seeded, 1, sale(100))
    await runConversionsRoutine()
    await prove(seeded)
    let done = false
    let waiting: Promise<void> = Promise.resolve()
    mocks.send.mockImplementation(async () => {
      await MarketingMetaWhatsAppConnection.updateOne({ companyId }, { $set: { modo: 'pausado' }, $inc: { revisao: 1 } })
      waiting = awaitDepartures(companyId).then(() => { done = true })
      await new Promise((resolve) => setTimeout(resolve, 400))
      expect(done).toBe(false)
      return { ok: true, data: { events_received: 1 } }
    })
    await runConversionsRoutine(later(5))
    await waiting
    expect(mocks.send).toHaveBeenCalledTimes(1)
    expect((await meta())[0]).toMatchObject({ situacao: 'aceito' })
  })

  it('envio parado depois do commit da saída, mescla com um já aceito e pausa: ela só conclui depois da chamada', async () => {
    const seeded = await seed()
    await event(seeded, 1, sale(100))
    await runConversionsRoutine()
    await prove(seeded)
    const [delivery] = await meta()
    const [kept, other] = [id(), id()]
    const { _id: _lost, ...copy } = (await MarketingConversion.findById(delivery!.conversionId).lean())!
    await MarketingConversion.collection.insertOne({ ...copy, _id: kept, leadId: other, identidade: `venda:${String(other)}`, ocorridaEm: at(0) } as never)
    await MarketingMetaDispatch.create({ companyId, conversionIds: [kept], situacao: 'aceita', revisao: 1, deliveryId: id(), canal: 'meta_whatsapp', token: 'aceito', iniciadaEm: at(0), concluidaEm: at(0) })
    const order: string[] = []
    let paused: Promise<unknown> = Promise.resolve()
    let held = false
    const original = transactions.inTransaction
    const spy = vi.spyOn(transactions, 'inTransaction').mockImplementation(async (run) => {
      const result = await original(run)
      // O commit da saída aconteceu e a resposta ainda não chegou a quem envia.
      if (!held && (await MarketingMetaDeparture.countDocuments({ companyId })) > 0) {
        held = true
        await mergeConversions(String(companyId), seeded.leadId, other)
        expect(await MarketingMetaDispatch.find({ companyId }).lean()).toMatchObject([{ token: 'aceito' }])
        const ctx = { companyId: String(companyId), auth: { userId: 'a', authId: 'a' }, can: () => true, scope: async () => ({ allowed: true, dimensions: {} }) } as never
        paused = pauseConnection(ctx, String(seeded.connectionId), 1).then(() => order.push('pausa concluída'))
        await vi.waitFor(async () => expect(await MarketingMetaWhatsAppConnection.findById(seeded.connectionId).lean()).toMatchObject({ modo: 'pausado' }))
        await new Promise((resolve) => setTimeout(resolve, 300))
      }
      return result
    })
    mocks.send.mockImplementation(async () => { order.push('meta'); return { ok: true, data: { events_received: 1 } } })
    await runConversionsRoutine(later(5))
    await paused
    spy.mockRestore()
    expect(order).toEqual(['meta', 'pausa concluída'])
    expect(await MarketingMetaDeparture.countDocuments({ companyId })).toBe(0)
  })

  it('interrupção, mescla, recuperação e conferência: um marco e um aceite, na ocorrência que ficou', async () => {
    const seeded = await seed()
    await event(seeded, 1, sale(100))
    await runConversionsRoutine()
    const [delivery] = await meta()
    const lost = delivery!.conversionId
    await MarketingMetaDispatch.create({ companyId, conversionIds: [lost], situacao: 'transmitindo', revisao: 1, deliveryId: delivery!._id, canal: 'meta_whatsapp', token: 't', iniciadaEm: at(0), concluidaEm: null })
    const [kept, other] = [id(), id()]
    const { _id: _lost, ...copy } = (await MarketingConversion.findById(lost).lean())!
    await MarketingConversion.collection.insertOne({ ...copy, _id: kept, leadId: other, identidade: `venda:${String(other)}`, ocorridaEm: at(0) } as never)
    await mergeConversions(String(companyId), seeded.leadId, other)
    await runConversionsRoutine(later(5))
    const marks = async () => (await MarketingConversion.find({ _id: { $in: [lost, kept] } }).sort({ metaContadaEm: 1 }).lean()).map((doc) => [String(doc._id), Boolean(doc.metaContadaEm), Boolean(doc.metaAceitaEm)])
    expect(await marks()).toEqual([[String(lost), false, false], [String(kept), true, false]])
    await countConclusion(companyId, kept, 'aceito', at(0), null)
    await countAcceptance(companyId, kept)
    expect(await marks()).toEqual([[String(lost), false, false], [String(kept), true, true]])
  })

  it('confirmação de ativação vencida não é consumida, pelo relógio do banco', async () => {
    const { connectionId } = await seed('simulacao')
    const ctx = { companyId: String(companyId), auth: { userId: 'a' } } as never
    const pending = (expiraEm: Date) => MarketingMetaWhatsAppConnection.findOneAndUpdate({ _id: connectionId }, { $set: { confirmacaoAtivacao: { hash: 'h', revisao: 1, expiraEm } } }, { returnDocument: 'after' }).lean()
    await expect(saveConnection(ctx, (await pending(later(-1)))! as never, { modo: 'transmissao' }, 'h')).rejects.toMatchObject({ code: 'ACTIVATION_NOT_CONFIRMED' })
    expect(await saveConnection(ctx, (await pending(later(1)))! as never, { modo: 'transmissao' }, 'h')).toMatchObject({ modo: 'transmissao', revisao: 2 })
  })

  it('a simulação não reserva, e ativar depois não envia o que foi simulado', async () => {
    const seeded = await seed('simulacao')
    await event(seeded, 1, sale(100))
    await runConversionsRoutine()
    await prove(seeded)
    await runConversionsRoutine()
    await MarketingMetaWhatsAppConnection.updateOne({ _id: seeded.connectionId }, { $set: { modo: 'transmissao', ativadaEm: new Date() } })
    await runConversionsRoutine(later(5))
    expect((await meta()).map((item) => [item.modo, item.situacao])).toEqual([['simulacao', 'simulado']])
    expect(await MarketingMetaDispatch.countDocuments({})).toBe(0)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('eliminar a conversão apaga comprovação e envio', async () => {
    const seeded = await seed()
    await event(seeded, 1, sale(100))
    await runConversionsRoutine()
    await prove(seeded)
    await runConversionsRoutine()
    await deleteConversions([(await meta())[0]!.conversionId])
    for (const model of [MarketingConversion, MarketingConversionDelivery, MarketingConversionEvidence, MarketingMetaDispatch]) expect(await (model as unknown as typeof MarketingConversion).countDocuments({})).toBe(0)
  })
})
