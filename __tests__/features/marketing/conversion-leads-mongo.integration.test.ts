import mongoose, { Types } from 'mongoose'
import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest'
import { encryptSecret } from '@/lib/crypto/secretBox'
import { Lead } from '@/lib/db/models/Lead'
import { MarketingMetaForm } from '@/lib/db/models/MarketingMetaForm'
import { MarketingMetaPage } from '@/lib/db/models/MarketingMetaPage'
import { MarketingMetaReceipt } from '@/lib/db/models/MarketingMetaReceipt'
import { MarketingConversion } from '@/lib/db/models/MarketingConversion'
import { mark } from '@/features/marketing/conversions/destinations/meta-conversion-leads/telemetry'
import { metaQueues } from '@/features/marketing/conversions/services/meta-queues'
import { MarketingConversionDelivery as Deliveries } from '@/lib/db/models/MarketingConversionDelivery'
import { MarketingEventDefinition } from '@/lib/db/models/MarketingEventDefinition'
import { MarketingEventVersion } from '@/lib/db/models/MarketingEventVersion'
import { MarketingInteraction } from '@/lib/db/models/MarketingInteraction'
import { MarketingEvidence } from '@/lib/db/models/MarketingEvidence'
import { MarketingConsent } from '@/lib/db/models/MarketingConsent'
import { submissionKey } from '@/features/marketing/meta-lead-ads/utils/identity'
import { FACTORY_POLICY } from '@/features/marketing/utils/expiration'
import { registerOccurrence } from '@/features/marketing/conversions/services/occurrence-service'
import { inTransaction } from '@/lib/db/transaction'
import { loadStage } from '@/features/marketing/conversions/destinations/meta-conversion-leads/delivery-case'
import { marketingMetaConversionLeadsMigration as migration } from '@/lib/db/migrations/marketing-meta-conversion-leads'
import { MarketingMetaConversionLeadsConnection as Connections } from '@/lib/db/models/MarketingMetaConversionLeadsConnection'
import { MarketingMetaDispatch } from '@/lib/db/models/MarketingMetaDispatch'
import { beginDispatch, settleDispatch } from '@/features/marketing/conversions/services/meta-dispatch'
const uri = process.env.MONGODB_TEST_URI
const dbName = `zc101_conversion_leads_${Date.now()}_${process.pid}`
describe.skipIf(!uri)('Exclusividade de transmissão no MongoDB isolado', () => {
  beforeAll(async () => {
    vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', 'chave-de-teste')
    await mongoose.connect(uri!, { dbName, autoIndex: false, autoCreate: false })
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 })
    if (!hello.setName) throw new Error('MONGODB_TEST_URI deve apontar para um replica set isolado de testes.')
  })
  afterAll(async () => {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
    vi.unstubAllEnvs()
  })
  it('registra o primeiro aceite elegível e a recuperação no MongoDB', async () => {
    const companyId = new Types.ObjectId(), _id = new Types.ObjectId()
    const collection = mongoose.connection.collection(MarketingConversion.collection.name)
    await collection.insertOne({ companyId, _id, consolidadaEm: null, marcosFormulario: ['falhou'] })
    await mark(companyId, _id, 'aceito')
    expect((await collection.findOne({ companyId, _id }))?.marcosFormulario).toEqual(['falhou'])
    await mark(companyId, _id, 'elegivel')
    await Promise.all([mark(companyId, _id, 'aceito'), mark(companyId, _id, 'aceito')])
    expect((await collection.findOne({ companyId, _id }))?.marcosFormulario).toEqual(['falhou', 'elegivel', 'aceito', 'recuperado'])
  })
  it('seleciona cada entrega em apenas uma fila', async () => {
    const companyId = new Types.ObjectId(), conexaoId = new Types.ObjectId()
    const collection = mongoose.connection.collection(Deliveries.collection.name)
    const formularioMeta = { ordem: 0 }
    await collection.insertMany([{}, { canal: 'meta_whatsapp' }, { canal: 'meta_web' }, { formularioMeta }, { formularioMeta, canal: 'meta_conversion_leads' }]
      .map((item, i) => ({ companyId, conexaoId, conversionId: new Types.ObjectId(), i, ...item })))
    for (const [name, filter] of Object.entries(metaQueues)) {
      const rows = await collection.find({ companyId, ...filter }).sort({ i: 1 }).toArray()
      expect(rows.map(r => r.i)).toEqual(name === 'forms' ? [3, 4] : name === 'web' ? [2] : [0, 1])
    }
  })
  it('reconhece índice equivalente, repete a migração e disputa um formulário em comum', async () => {
    await Connections.collection.createIndex({ companyId: 1, formularios: 1 }, { unique: true, name: 'equivalente', partialFilterExpression: { modo: 'transmissao' } })
    await migration.run()
    await migration.run()
    const companyId = new Types.ObjectId()
    const create = (form: string, company = companyId) =>
      Connections.create({ companyId: company, nome: 'Conjunto', datasetId: '12345', inicio: new Date(), formularios: ['comum', form], credencial: {} })
    const a = await create('a'),
      b = await create('b')
    const activate = (_id: Types.ObjectId) => Connections.updateOne({ _id, companyId }, { $set: { modo: 'transmissao' } }).exec()
    const results = await Promise.allSettled([activate(a._id), activate(b._id)])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 11000 } })
    const other = await create('a', new Types.ObjectId())
    other.modo = 'transmissao'
    await other.save()
    await Connections.updateMany({ companyId }, { $set: { modo: 'pausado' } })
    expect((await activate(b._id)).matchedCount).toBe(1)
  })
  it('relê o fato e a evidência cifrada após a associação e bloqueia a revogação antes do envio', async () => {
    const oid = () => new Types.ObjectId()
    const companyId = oid(),
      contactId = oid(),
      leadId = oid(),
      definitionId = oid(),
      receiptId = oid(),
      interactionId = oid(),
      consentId = oid()
    const now = new Date(),
      inicio = new Date(+now - 60000),
      ocorridaEm = new Date(+now - 10000),
      venceEm = new Date(+now + 86400000)
    const ctx = { now, policy: FACTORY_POLICY, availability: { ativadoEm: inicio, impedimento: null, finalidades: ['atribuicao', 'compartilhamento'] } }
    const form = { companyId, pageId: '12', formId: '34' }
    const leadgenId = '98765432101234567'
    const data = { pageId: form.pageId, formId: form.formId, leadgenId, geradaEm: inicio.toISOString() }
    const local = oid()
    const insert = (name: string, doc: Record<string, unknown>) => mongoose.connection.collection(name).insertOne({ companyId, ...doc })
    await insert(Lead.collection.name, { _id: leadId, contactId })
    await insert(MarketingMetaPage.collection.name, { pageId: form.pageId, estado: 'operacional' })
    await insert(MarketingMetaForm.collection.name, { ...form, _id: local, ativo: true })
    await insert(MarketingMetaReceipt.collection.name, {
      ...form,
      _id: receiptId,
      leadId,
      contactId,
      criado: true,
      origemPendente: true,
      estado: 'vinculado',
      resolvidaEm: ocorridaEm,
      submetidaEm: inicio,
      apagarEm: venceEm,
      chave: submissionKey({ ...data, companyId: String(companyId) }),
    })
    const event = { companyId, acontecimento: 'criacao_lead' as const, referencia: null, ativo: true, nome: 'Entrada' }
    await insert(MarketingEventDefinition.collection.name, { ...event, _id: definitionId })
    const version = new MarketingEventVersion({ ...event, definitionId, versao: 1, inicio })
    await Connections.create({
      companyId,
      nome: 'CRM',
      datasetId: '1234',
      inicio,
      formularios: [String(local)],
      credencial: encryptSecret('teste'),
      etapas: [{ eventoId: String(definitionId), nome: 'Lead', acontecimento: event.acontecimento, referencia: null }],
    })
    const fact = { ...event, lead: { _id: leadId }, ocorridaEm, caminho: 'meta_lead_ads', versoes: [version.toObject()] }
    const register = () => inTransaction((session) => registerOccurrence(fact, { ...ctx, session }))
    expect(await register()).toBe('registrada')
    expect(await register()).toBe('duplicada')
    const row = await Deliveries.findOne({ companyId, 'formularioMeta.receiptId': receiptId }).orFail()
    const evaluate = async () => (await loadStage(row.toObject(), ctx))?.snapshot.avaliacao
    expect((await evaluate())?.impedimentos[0]).toBe('estagio_anterior')
    const auth = { contactId, manifestadaEm: inicio, registradaEm: inicio, validaAte: venceEm, politicaVersao: 0, estado: 'autorizada' }
    await insert(MarketingConsent.collection.name, { ...auth, _id: consentId, finalidade: 'atribuicao' })
    await insert(MarketingConsent.collection.name, { ...auth, finalidade: 'compartilhamento' })
    const evidence = { contactId, consentId, ocorridaEm: inicio, venceEm, politicaVersao: 0 }
    await insert(MarketingInteraction.collection.name, {
      ...evidence,
      _id: interactionId,
      leadId,
      natureza: 'aquisicao',
      canal: 'formulario_meta',
      fonte: 'meta',
      classificacao: 'formulario_meta',
      formulario: { id: String(local) },
      chave: `meta-lead:${receiptId}`,
      autorizacao: auth,
    })
    await insert(MarketingEvidence.collection.name, { ...evidence, interactionId, dados: encryptSecret(JSON.stringify(data)) })
    await MarketingMetaReceipt.updateOne({ companyId, _id: receiptId }, { $set: { origemPendente: false } })
    expect(await evaluate()).toMatchObject({ elegivel: true, impedimentos: [] })
    await MarketingConsent.updateOne({ companyId, contactId, finalidade: 'compartilhamento' }, { $set: { estado: 'revogada' } })
    expect((await evaluate())?.impedimentos).toContain('compartilhamento_ausente')
  })
  it('mantém a reserva depois de aceite ou incerteza em outro canal', async () => {
    await MarketingMetaDispatch.createIndexes()
    const request = {
      companyId: new Types.ObjectId(),
      conversionId: new Types.ObjectId(),
      deliveryId: new Types.ObjectId(),
      canal: 'meta_whatsapp',
      token: 'w',
      now: new Date(),
      revisao: 1,
    }
    expect(await beginDispatch(request)).toEqual({ ok: true })
    const stage = { ...request, token: 's', canal: 'meta_conversion_leads', deliveryId: new Types.ObjectId(), revisao: 2 }
    expect(await beginDispatch(stage)).toEqual({ ok: false, aguardar: true })
    await settleDispatch(request.companyId, 'w', 'incerta', new Date())
    expect(await beginDispatch(stage)).toMatchObject({ impedimento: 'resultado_incerto' })
    await settleDispatch(request.companyId, 'w', 'aceita', new Date())
    expect(await beginDispatch(stage)).toMatchObject({ impedimento: 'revisao_transmitida' })
  })
})
