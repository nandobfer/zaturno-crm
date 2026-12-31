import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'

/**
 * Meta Ads (ZC-99) contra um MongoDB REAL, com a Meta simulada: do formulário e da venda ao envio único, disputa com a
 * Meta Ads — WhatsApp, revogação e retomada. Só roda com `MONGODB_TEST_URI` (replica set); usa um banco descartável.
 */

const URI = process.env.MONGODB_TEST_URI
const MINUTE = 60_000
const DAY = 86_400_000
const BASE = Date.now() - 120 * MINUTE
const at = (minute: number) => new Date(BASE + minute * MINUTE)
const later = (minutes: number) => new Date(Date.now() + minutes * MINUTE)

const mocks = vi.hoisted(() => ({ send: vi.fn(), plan: vi.fn() }))
vi.mock('@/lib/crypto/secretBox', () => ({ decryptSecret: (box: { valor: string }) => box.valor }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: vi.fn(), publishToChannels: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({ ...(await original<object>()), marketingPlanAvailability: mocks.plan }))
vi.mock('@/features/marketing/services/access', async (original) => ({ ...(await original<object>()), assertCanConfigureMarketing: vi.fn() }))
vi.mock('@/features/marketing/conversions/destinations/meta/graph-client', async (original) => ({ ...(await original<object>()), sendMetaEvent: mocks.send }))

import { Contact } from '@/lib/db/models/Contact'
import { Lead } from '@/lib/db/models/Lead'
import { MarketingConsent } from '@/lib/db/models/MarketingConsent'
import { MarketingConversion } from '@/lib/db/models/MarketingConversion'
import { MarketingConversionAttempt } from '@/lib/db/models/MarketingConversionAttempt'
import { MarketingConversionDelivery } from '@/lib/db/models/MarketingConversionDelivery'
import { MarketingConversionEvidence } from '@/lib/db/models/MarketingConversionEvidence'
import { MarketingConversionRevision } from '@/lib/db/models/MarketingConversionRevision'
import { MarketingEventDefinition } from '@/lib/db/models/MarketingEventDefinition'
import { MarketingEventVersion } from '@/lib/db/models/MarketingEventVersion'
import { MarketingMetaDispatch } from '@/lib/db/models/MarketingMetaDispatch'
import { MarketingMetaWebConnection } from '@/lib/db/models/MarketingMetaWebConnection'
import { MarketingSettings } from '@/lib/db/models/MarketingSettings'
import { MarketingSite } from '@/lib/db/models/MarketingSite'
import { MarketingSubmission } from '@/lib/db/models/MarketingSubmission'
import { MarketingWebConversionEvidence } from '@/lib/db/models/MarketingWebConversionEvidence'
import { marketingConversionsMigration } from '@/lib/db/migrations/marketing-conversions'
import { marketingMetaWebMigration, metaWebIndexPlan } from '@/lib/db/migrations/marketing-meta-web'
import { marketingMetaWhatsAppMigration } from '@/lib/db/migrations/marketing-meta-whatsapp'
import { Metrics } from '@/lib/analytics/metrics'
import { updateConnection } from '@/features/marketing/conversions/destinations/meta-web/connection-service'
import { recordLeadEvent, type LeadEventInput } from '@/features/funnel/services/lead-access'
import { newMarker } from '@/features/marketing/conversions/marker'
import { wakeMetaDeliveries } from '@/features/marketing/conversions/destinations/meta-whatsapp/enqueue'
import { runConversionsRoutine } from '@/features/marketing/conversions/services/conversion-processor'
import { closeConversions } from '@/features/marketing/conversions/services/conversion-privacy'
import { beginDispatch } from '@/features/marketing/conversions/services/meta-dispatch'
import { loadDestinations } from '@/features/marketing/conversions/services/conversion-destinations'
import { closeInteractions } from '@/features/marketing/services/consent-effects'
import { formReference } from '@/features/marketing/conversions/utils/form-reference'

const companyId = new Types.ObjectId()
const id = () => new Types.ObjectId()
type Seed = Awaited<ReturnType<typeof seed>>
const terms = { politicaVersao: 0, venceEm: new Date(BASE + 60 * DAY) }

async function authorize(contactId: Types.ObjectId, submissaoId: Types.ObjectId | null) {
  const records = await Promise.all(['atribuicao', 'compartilhamento'].map((finalidade) => MarketingConsent.create({ companyId, contactId, submissaoId, finalidade, estado: 'autorizada', fonte: submissaoId ? 'formulario' : 'whatsapp', textoVersao: 1, evidenciaRef: 'prova', manifestadaEm: at(-10), registradaEm: at(-10), registradaPor: 'a', politicaVersao: 0, validaAte: new Date(BASE + 300 * DAY) })))
  return records.map((record) => record._id)
}

/** Lead aberto, eventos e vínculo de um site com Pixel. */
async function seed(modo: 'transmissao' | 'simulacao' = 'transmissao') {
  const ids = { contactId: id(), leadId: id(), siteId: id(), formId: id(), form: id(), sale: id(), connectionId: id() }
  await Contact.collection.insertOne({ _id: ids.contactId, companyId, nome: 'Ana', celular: '5541999990000', clientId: null } as never)
  await Lead.collection.insertOne({ _id: ids.leadId, companyId, codigo: String(ids.leadId), etapa: 'lead', emAndamento: true, contactId: ids.contactId, clientId: null } as never)
  await MarketingEventVersion.create({ companyId, definitionId: ids.form, versao: 1, nome: 'Formulário', acontecimento: 'submissao_site', referencia: formReference(ids.formId), ativo: true, inicio: at(0), fim: null, autor: 'a' })
  await MarketingEventVersion.create({ companyId, definitionId: ids.sale, versao: 1, nome: 'Venda', acontecimento: 'venda', referencia: null, ativo: true, inicio: at(0), fim: null, autor: 'a' })
  await MarketingMetaWebConnection.collection.insertOne({
    _id: ids.connectionId, companyId, nome: 'Site', contaAnuncios: '55555', empresaMetaId: '88888', datasetId: '77777', credencial: { valor: 'token' }, credencialEm: at(0), siteIds: [ids.siteId], semSite: false, pixel: { modo: 'existente', pixelId: '77777' },
    modo, ativadaEm: modo === 'transmissao' ? at(0) : null, atencao: null, verificacao: { em: at(0), aprovada: true, itens: [] }, ultimoTeste: null, usadaEm: null, confirmacaoAtivacao: null, revisao: 1, createdBy: 'a', updatedBy: 'a', createdAt: at(0), updatedAt: at(0),
    mapeamentos: [{ eventoMeta: 'Lead', definitionId: ids.form, desde: at(0), ate: null }, { eventoMeta: 'Purchase', definitionId: ids.sale, desde: at(0), ate: null }],
  } as never)
  return ids
}

/** Envio concluído, com as autorizações e os sinais dele. */
async function submit(seeded: Seed, identificador: string, minute: number, signals: object = {}) {
  const _id = id()
  const consents = await authorize(seeded.contactId, _id)
  await MarketingSubmission.collection.insertOne({ _id, companyId, siteId: seeded.siteId, formId: seeded.formId, identificador, contactId: seeded.contactId, leadId: seeded.leadId, estado: 'concluida', recebidaEm: at(minute + 1), ocorridaEm: at(minute), marketing: newMarker(at(minute)), expiraEm: new Date(BASE + 90 * DAY) } as never)
  await MarketingWebConversionEvidence.collection.insertOne({ _id: id(), companyId, submissaoId: _id, siteId: seeded.siteId, contactId: seeded.contactId, consentId: consents[1], ocorridaEm: at(minute), ...terms, dados: { valor: JSON.stringify({ pagina: 'https://acme.test/contato', navegador: 'Navegador do visitante', fbc: null, fbp: 'fb.1.1700000000000.1', pixel: { id: '77777', evento: 'Lead' }, ...signals }) } } as never)
  return { _id, consents }
}
const sell = ({ leadId }: Seed, minute: number, extra: object = {}) => recordLeadEvent({ companyId: String(companyId), leadId, tipo: 'etapa', de: 'lead', para: 'convertido', venda: { quoteId: id(), valor: 1250.9, moeda: 'BRL' }, caminho: 'arrastar', userId: null, em: at(minute), ...extra } as unknown as LeadEventInput)
async function declare(seeded: Seed, canal: string) {
  const conversion = (await MarketingConversion.findOne({ companyId, acontecimento: 'venda', vigente: true }).lean())!
  await MarketingConversionEvidence.updateOne({ companyId, conversionId: conversion._id, revisao: conversion.revisao }, { $set: { canal, contactId: seeded.contactId, confirmadaPor: 'a', confirmadaEm: new Date(), ocorridaEm: conversion.ocorridaEm, ...terms } }, { upsert: true })
  await wakeMetaDeliveries(companyId, [conversion._id], new Date(0))
  return conversion
}
const deliveries = () => MarketingConversionDelivery.find({ companyId, canal: 'meta_web' }).sort({ criadaEm: 1, _id: 1 }).lean()
const sent = () => mocks.send.mock.calls.map((call) => call[2])

describe.skipIf(!URI)('Meta Ads no MongoDB real', () => {
  beforeAll(async () => {
    await mongoose.connect(URI!, { dbName: `zc99_meta_${Date.now()}_${process.pid}`, autoIndex: false })
    await marketingConversionsMigration.run()
    await marketingMetaWhatsAppMigration.run()
    await marketingMetaWebMigration.run()
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  beforeEach(async () => {
    for (const model of Object.values(mongoose.models)) await model.collection.deleteMany({})
    await MarketingSettings.create({ companyId, ativo: true, ativadoEm: at(-60), finalidades: ['atribuicao', 'compartilhamento'], textos: [], versao: 1 })
    mocks.plan.mockReset()
    mocks.plan.mockResolvedValue({ available: true, reason: null })
    mocks.send.mockReset()
    mocks.send.mockResolvedValue({ ok: true, data: { events_received: 1 } })
  })

  it('a migração cria os índices e repete sem erro', async () => {
    await marketingMetaWebMigration.run()
    for (const { model, specs } of metaWebIndexPlan()) {
      const keys = (await model.collection.listIndexes().toArray()).map((index) => JSON.stringify(index.key))
      for (const spec of specs) expect(keys).toContain(JSON.stringify(spec.key))
    }
  })

  it('dois formulários no mesmo lead saem como dois eventos, uma vez cada, com a chave do Pixel', async () => {
    const seeded = await seed()
    await submit(seeded, 'envio-aaaaaaaaaaaaaaaa', 1)
    await submit(seeded, 'envio-bbbbbbbbbbbbbbbb', 2)
    await runConversionsRoutine()
    await runConversionsRoutine(later(5))
    expect((await deliveries()).map((item) => item.situacao)).toEqual(['aceito', 'aceito'])
    expect(sent().map((item) => item.event_id).sort()).toEqual(['envio-aaaaaaaaaaaaaaaa', 'envio-bbbbbbbbbbbbbbbb'])
    expect(sent()[0]).toMatchObject({ event_name: 'Lead', action_source: 'website', event_source_url: 'https://acme.test/contato', user_data: { client_user_agent: 'Navegador do visitante' } })
    expect(JSON.stringify(sent())).not.toContain('41999990000')
  })

  it('venda: espera o canal, sai uma vez com o valor, e a versão corrigida não é reenviada', async () => {
    const seeded = await seed()
    await authorize(seeded.contactId, null)
    await MarketingMetaWebConnection.updateOne({ companyId }, { $set: { siteIds: [] } })
    await sell(seeded, 1)
    await runConversionsRoutine()
    expect((await deliveries()).map((item) => item.situacao)).toEqual(['aguardando'])
    const conversion = await declare(seeded, 'loja')
    await runConversionsRoutine(later(5))
    expect(sent()).toMatchObject([{ event_name: 'Purchase', event_id: `crm-${String(conversion._id)}`, action_source: 'physical_store', custom_data: { value: 1250.9, currency: 'BRL' } }])
    await sell(seeded, 2, { tipo: 'reabertura', de: 'convertido', para: 'lead', venda: undefined })
    await sell(seeded, 3)
    await runConversionsRoutine()
    await declare(seeded, 'loja')
    await runConversionsRoutine(later(5))
    expect(mocks.send).toHaveBeenCalledTimes(1)
    expect((await deliveries()).at(-1)).toMatchObject({ situacao: 'bloqueado', impedimentos: ['revisao_transmitida'] })
  })

  it('duas rotas Meta ao mesmo tempo: só uma reserva', async () => {
    const conversionId = id()
    const request = (canal: string) => ({ companyId, conversionId, revisao: 1, deliveryId: id(), canal, token: String(id()), now: new Date() })
    const results = await Promise.allSettled([beginDispatch(request('meta_whatsapp')), beginDispatch(request('meta_web'))])
    expect(results.filter((item) => item.status === 'fulfilled' && item.value.ok)).toHaveLength(1)
    expect(await MarketingMetaDispatch.countDocuments({ companyId })).toBe(1)
  })

  it('revogar antes do envio apaga os sinais e nada sai', async () => {
    const seeded = await seed()
    const { consents } = await submit(seeded, 'envio-aaaaaaaaaaaaaaaa', 1)
    await MarketingConsent.updateOne({ _id: consents[1] }, { $set: { estado: 'revogada', encerradaEm: new Date(), revogadaEm: new Date() } })
    await closeInteractions(String(companyId), [consents[1]!], new Date())
    await closeConversions(String(companyId), [consents[1]!], 'autorizacao_encerrada')
    await runConversionsRoutine()
    expect(mocks.send).not.toHaveBeenCalled()
    expect((await deliveries()).map((item) => item.situacao)).toEqual(['bloqueado'])
    expect(await MarketingWebConversionEvidence.countDocuments({})).toBe(0)
  })

  it('sem confirmação da Meta fica incerto e não repete', async () => {
    const seeded = await seed()
    await submit(seeded, 'envio-aaaaaaaaaaaaaaaa', 1)
    mocks.send.mockResolvedValue({ ok: false, falha: 'ambiguo', esperarMs: null })
    await runConversionsRoutine()
    await runConversionsRoutine(later(60))
    expect(mocks.send).toHaveBeenCalledTimes(1)
    expect((await deliveries())[0]).toMatchObject({ situacao: 'incerto' })
    expect(await MarketingMetaDispatch.findOne({ companyId }).lean()).toMatchObject({ situacao: 'incerta', canal: 'meta_web' })
  })

  it('pausar e reativar com a venda na fila: ela é anterior à nova ativação e não sai', async () => {
    const seeded = await seed()
    await authorize(seeded.contactId, null)
    await MarketingMetaWebConnection.updateOne({ companyId }, { $set: { siteIds: [] } })
    await sell(seeded, 1)
    await runConversionsRoutine()
    expect((await deliveries()).map((item) => item.situacao)).toEqual(['aguardando'])
    await MarketingMetaWebConnection.updateOne({ companyId }, { $set: { ativadaEm: at(30) } })
    await declare(seeded, 'loja')
    await runConversionsRoutine(later(5))
    expect(mocks.send).not.toHaveBeenCalled()
    expect((await deliveries())[0]).toMatchObject({ situacao: 'bloqueado', impedimentos: ['fora_da_transmissao'] })
  })

  it('venda de lead sem site: com um vínculo por site, sai só pelo que aceita esses resultados', async () => {
    const seeded = await seed()
    await authorize(seeded.contactId, null)
    const base = (await MarketingMetaWebConnection.findOne({ companyId }).lean())!
    await MarketingMetaWebConnection.collection.insertOne({ ...base, _id: id(), nome: 'Outro site', datasetId: '99999', siteIds: [id()], semSite: true } as never)
    await sell(seeded, 1)
    await runConversionsRoutine()
    await declare(seeded, 'loja')
    await runConversionsRoutine(later(5))
    expect(await deliveries()).toHaveLength(1)
    expect((await deliveries())[0]).toMatchObject({ situacao: 'aceito', eventoMeta: 'Purchase' })
    expect(mocks.send.mock.calls.map((call) => call[0])).toEqual(['99999'])
  })

  const ctx = { companyId: String(companyId), auth: { userId: 'a', authId: 'a' }, can: () => true } as never
  const fields = { revisao: 1, nome: 'Vínculo', contaAnuncios: '55555', empresaMetaId: '88888' }

  /** Dois vínculos transmitindo, um por site; só o primeiro recebe as vendas de leads sem site. */
  async function twoConnections() {
    const seeded = await seed()
    await authorize(seeded.contactId, null)
    const [otherId, otherSite, other] = [id(), id(), id()]
    await MarketingSite.collection.insertMany([seeded.siteId, otherSite].map((_id) => ({ _id, companyId, publicId: String(_id), nome: 'Loja', ativo: true })) as never)
    const definition = (_id: Types.ObjectId, acontecimento: string, referencia: string | null) => ({ _id, companyId, chave: String(_id), nome: acontecimento, acontecimento, referencia, ativo: true, versao: 1 })
    await MarketingEventDefinition.collection.insertMany([definition(seeded.sale, 'venda', null), definition(seeded.form, 'submissao_site', `site:${String(seeded.siteId)}`), definition(other, 'submissao_site', `site:${String(otherSite)}`)] as never)
    await MarketingMetaWebConnection.updateOne({ _id: seeded.connectionId }, { $set: { semSite: true } })
    const base = (await MarketingMetaWebConnection.findOne({ companyId }).lean())!
    await MarketingMetaWebConnection.collection.insertOne({ ...base, _id: otherId, nome: 'Outro site', datasetId: '99999', pixel: { modo: 'ausente', pixelId: null }, siteIds: [otherSite], semSite: false } as never)
    /** Tira a venda do primeiro vínculo. */
    const dropSale = () => updateConnection(ctx, String(seeded.connectionId), { ...fields, datasetId: '77777', siteIds: [String(seeded.siteId)], semSite: true, pixel: { modo: 'existente', pixelId: '77777' }, mapeamentos: [{ eventoMeta: 'Lead', eventoId: String(seeded.form) }] } as never)
    /** Liga as vendas de leads sem site no outro. */
    const takeSiteless = () => updateConnection(ctx, String(otherId), { ...fields, datasetId: '99999', siteIds: [String(otherSite)], semSite: true, pixel: { modo: 'ausente', pixelId: null }, mapeamentos: [{ eventoMeta: 'Purchase', eventoId: String(seeded.sale) }] } as never)
    return { seeded, otherId, dropSale, takeSiteless }
  }

  it('venda pendente num vínculo: tirar o evento dele e ligar os leads sem site em outro não a torna disputada', async () => {
    const { seeded, otherId, dropSale, takeSiteless } = await twoConnections()
    await sell(seeded, 1)
    await runConversionsRoutine()
    expect((await deliveries()).map((item) => [String(item.conexaoId), item.situacao])).toEqual([[String(seeded.connectionId), 'aguardando']])
    await dropSale()
    await takeSiteless()
    await declare(seeded, 'loja')
    await runConversionsRoutine(later(5))
    expect((await deliveries()).map((item) => [item.situacao, item.impedimentos])).toEqual([['aceito', []]])
    expect(mocks.send.mock.calls.map((call) => call[0])).toEqual(['77777'])
    // Dali em diante, as vendas sem site são do outro vínculo.
    const leadId = id()
    await Lead.collection.insertOne({ _id: leadId, companyId, codigo: String(leadId), etapa: 'lead', emAndamento: true, contactId: seeded.contactId, clientId: null } as never)
    await sell({ ...seeded, leadId }, 0, { em: new Date() })
    await runConversionsRoutine(later(5))
    expect(String((await deliveries()).at(-1)!.conexaoId)).toBe(String(otherId))
  })

  it('edição que começa antes da venda e grava depois da outra: a venda segue só para quem já a recebia', async () => {
    const { seeded, dropSale, takeSiteless } = await twoConnections()
    const tick = () => new Promise((resolve) => setTimeout(resolve, 10))
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    mocks.plan.mockImplementationOnce(async () => {
      await held
      return { available: true, reason: null }
    })
    const late = takeSiteless()
    await vi.waitFor(() => expect(mocks.plan).toHaveBeenCalledTimes(1))
    await tick()
    await sell(seeded, 0, { em: new Date() })
    await runConversionsRoutine()
    expect((await deliveries()).map((item) => [String(item.conexaoId), item.situacao])).toEqual([[String(seeded.connectionId), 'aguardando']])
    await tick()
    await dropSale()
    release()
    await late
    await declare(seeded, 'loja')
    await runConversionsRoutine(later(5))
    expect((await deliveries()).map((item) => [item.situacao, item.impedimentos])).toEqual([['aceito', []]])
    expect(mocks.send.mock.calls.map((call) => call[0])).toEqual(['77777'])
  })

  it('escolher o site num vínculo geral: a venda pendente desse site continua saindo por ele', async () => {
    const seeded = await seed()
    await authorize(seeded.contactId, null)
    await MarketingSite.collection.insertOne({ _id: seeded.siteId, companyId, publicId: 'site-x', nome: 'Loja', ativo: true } as never)
    await MarketingEventDefinition.collection.insertOne({ _id: seeded.sale, companyId, chave: 'venda', nome: 'Venda', acontecimento: 'venda', referencia: null, ativo: true, versao: 1 } as never)
    await MarketingMetaWebConnection.updateOne({ companyId }, { $set: { siteIds: [], mapeamentos: [{ eventoMeta: 'Purchase', definitionId: seeded.sale, desde: at(0), ate: null }] } })
    const { _id } = await submit(seeded, 'envio-aaaaaaaaaaaaaaaa', 1)
    await Lead.updateOne({ _id: seeded.leadId }, { $set: { submissaoOrigemId: _id } })
    await sell(seeded, 2)
    await runConversionsRoutine()
    expect((await deliveries()).map((item) => item.situacao)).toEqual(['aguardando'])
    await updateConnection(ctx, String(seeded.connectionId), { ...fields, datasetId: '77777', siteIds: [String(seeded.siteId)], semSite: false, pixel: { modo: 'existente', pixelId: '77777' }, mapeamentos: [{ eventoMeta: 'Purchase', eventoId: String(seeded.sale) }] } as never)
    await declare(seeded, 'loja')
    await runConversionsRoutine(later(5))
    expect((await deliveries()).map((item) => [item.situacao, item.impedimentos])).toEqual([['aceito', []]])
    expect(sent()).toMatchObject([{ event_name: 'Purchase' }])
  })

  it('retirar e reassociar o site: a venda pendente de antes não volta a sair', async () => {
    const [seeded, otherSite] = [await seed(), id()]
    await authorize(seeded.contactId, null)
    await MarketingSite.collection.insertMany([seeded.siteId, otherSite].map((_id) => ({ _id, companyId, publicId: String(_id), nome: 'Loja', ativo: true })) as never)
    await MarketingEventDefinition.collection.insertOne({ _id: seeded.sale, companyId, chave: 'venda', nome: 'Venda', acontecimento: 'venda', referencia: null, ativo: true, versao: 1 } as never)
    await MarketingMetaWebConnection.updateOne({ companyId }, { $set: { siteIds: [seeded.siteId, otherSite], mapeamentos: [{ eventoMeta: 'Purchase', definitionId: seeded.sale, desde: at(0), ate: null }] } })
    const { _id } = await submit(seeded, 'envio-aaaaaaaaaaaaaaaa', 1)
    await Lead.updateOne({ _id: seeded.leadId }, { $set: { submissaoOrigemId: _id } })
    await sell(seeded, 2)
    await runConversionsRoutine()
    expect((await deliveries()).map((item) => item.situacao)).toEqual(['aguardando'])
    const choose = (revisao: number, sites: Types.ObjectId[]) => updateConnection(ctx, String(seeded.connectionId), { ...fields, revisao, datasetId: '77777', siteIds: sites.map(String), semSite: false, pixel: { modo: 'existente', pixelId: '77777' }, mapeamentos: [{ eventoMeta: 'Purchase', eventoId: String(seeded.sale) }] } as never)
    await choose(1, [otherSite])
    await new Promise((resolve) => setTimeout(resolve, 10))
    await choose(2, [seeded.siteId, otherSite])
    await declare(seeded, 'loja')
    await runConversionsRoutine(later(5))
    expect((await deliveries()).map((item) => [item.situacao, item.impedimentos])).toEqual([['bloqueado', ['fora_da_transmissao']]])
    expect(mocks.send).not.toHaveBeenCalled()
  })

  /** Envio que chegou sem a origem, avaliado pela hora do recebimento (minuto 11); a origem traz o aceite no minuto 5. */
  async function lateOrigin(seeded: Seed) {
    const { _id } = await submit(seeded, 'envio-aaaaaaaaaaaaaaaa', 5)
    const [consents, signals] = [await MarketingConsent.find({ companyId }).lean(), await MarketingWebConversionEvidence.find({ companyId }).lean()]
    await MarketingConsent.deleteMany({})
    await MarketingWebConversionEvidence.deleteMany({})
    await MarketingSubmission.updateOne({ _id }, { $set: { ocorridaEm: null, recebidaEm: at(11) } })
    await runConversionsRoutine()
    return async () => {
      await MarketingConsent.collection.insertMany(consents as never)
      await MarketingWebConversionEvidence.collection.insertMany(signals as never)
      await MarketingSubmission.updateOne({ _id }, { $set: { ocorridaEm: at(5), marketing: newMarker(new Date(0)) } })
      await runConversionsRoutine(later(5))
    }
  }

  it('o horário do aceite atravessa a troca do mapeamento: sai o evento que valia nele, uma vez', async () => {
    const seeded = await seed()
    await MarketingMetaWebConnection.updateOne({ companyId }, { $set: { mapeamentos: [{ eventoMeta: 'Lead', definitionId: seeded.form, desde: at(0), ate: at(8) }, { eventoMeta: 'Contact', definitionId: seeded.form, desde: at(8), ate: null }] } })
    const complete = await lateOrigin(seeded)
    expect((await deliveries()).map((item) => [item.eventoMeta, item.situacao])).toEqual([['Contact', 'bloqueado']])
    await complete()
    expect((await deliveries()).map((item) => [item.eventoMeta, item.situacao])).toEqual([['Contact', 'substituido'], ['Lead', 'aceito']])
    expect(sent()).toMatchObject([{ event_name: 'Lead', event_id: 'envio-aaaaaaaaaaaaaaaa', event_time: Math.floor(at(5).getTime() / 1000) }])
    expect(await MarketingConversion.countDocuments({ companyId })).toBe(1)
  })

  it('o horário do aceite atravessa a troca da versão do evento: a avaliação local também é refeita', async () => {
    const seeded = await seed()
    await MarketingEventVersion.updateOne({ companyId, definitionId: seeded.form }, { $set: { fim: at(8) } })
    await MarketingEventVersion.create({ companyId, definitionId: seeded.form, versao: 2, nome: 'Contato', acontecimento: 'submissao_site', referencia: formReference(seeded.formId), ativo: true, inicio: at(8), fim: null, autor: 'a' })
    const metrics = new Metrics()
    vi.stubGlobal('zaturnoMetrics', metrics)
    const complete = await lateOrigin(seeded)
    expect((await MarketingConversion.findOne({ companyId }).lean())!.eventos).toMatchObject([{ versao: 2 }])
    await complete()
    vi.unstubAllGlobals()
    // Um fato, na primeira avaliação; as duas avaliações contam como tentativas.
    const total = (name: string) => metrics.render().split('\n').filter((line) => line.startsWith(`${name}{`)).reduce((sum, line) => sum + Number(line.split(' ').at(-1)), 0)
    expect([total('zaturno_ads_conversao_fatos_total'), total('zaturno_ads_conversao_tentativas_total')]).toEqual([1, 2])
    const conversion = (await MarketingConversion.findOne({ companyId }).lean())!
    expect(conversion).toMatchObject({ revisao: 1, situacao: 'simulado', ocorridaEm: at(5), eventos: [{ versao: 1, nome: 'Formulário' }] })
    expect(await MarketingConversionRevision.find({ companyId }).lean()).toMatchObject([{ numero: 1, ocorridaEm: at(5), eventos: [{ versao: 1 }] }])
    expect(await MarketingConversionAttempt.distinct('resultado', { companyId })).not.toContain('falha')
    expect(mocks.send).toHaveBeenCalledTimes(1)
  })

  it('no horário do aceite o evento ainda não existia: a ocorrência é cancelada e nada sai', async () => {
    const seeded = await seed()
    await MarketingEventVersion.updateOne({ companyId, definitionId: seeded.form }, { $set: { inicio: at(8) } })
    await (await lateOrigin(seeded))()
    expect(await MarketingConversion.findOne({ companyId }).lean()).toMatchObject({ vigente: false, situacao: 'cancelado' })
    expect(await MarketingConversionRevision.findOne({ companyId, numero: 2 }).lean()).toMatchObject({ tipo: 'cancelamento', motivo: 'horario_corrigido' })
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('o vínculo deixa de atender o site que trouxe o lead: a venda na fila não sai', async () => {
    const seeded = await seed()
    await authorize(seeded.contactId, null)
    const { _id } = await submit(seeded, 'envio-aaaaaaaaaaaaaaaa', 1)
    await Lead.collection.updateOne({ _id: seeded.leadId }, { $set: { submissaoOrigemId: _id } })
    await sell(seeded, 2)
    await runConversionsRoutine()
    mocks.send.mockClear()
    await MarketingMetaWebConnection.updateOne({ companyId }, { $set: { siteIds: [id()] } })
    await declare(seeded, 'loja')
    await runConversionsRoutine(later(5))
    expect(mocks.send).not.toHaveBeenCalled()
    expect((await deliveries()).find((item) => item.eventoMeta === 'Purchase')).toMatchObject({ situacao: 'bloqueado', impedimentos: expect.arrayContaining(['fora_da_transmissao']) })
  })

  it('o Pixel mediu com outro evento: o servidor não envia', async () => {
    const seeded = await seed()
    await submit(seeded, 'envio-aaaaaaaaaaaaaaaa', 1, { pixel: { id: '77777', evento: 'Contact' } })
    await runConversionsRoutine()
    expect(mocks.send).not.toHaveBeenCalled()
    expect((await deliveries())[0]).toMatchObject({ situacao: 'bloqueado', impedimentos: ['pixel_evento_divergente'], chavePixel: 'divergente' })
  })

  it('a ficha conta a chave do envio como ele foi avaliado, mesmo que o vínculo mude depois', async () => {
    const seeded = await seed()
    await MarketingMetaWebConnection.updateOne({ companyId }, { $set: { pixel: { modo: 'ausente', pixelId: null } } })
    await submit(seeded, 'envio-aaaaaaaaaaaaaaaa', 1, { pixel: null })
    await runConversionsRoutine()
    const read = async () => {
      const conversion = (await MarketingConversion.findOne({ companyId }).lean())!
      return (await loadDestinations([conversion])).get(String(conversion._id))![0]!
    }
    expect(await read()).toMatchObject({ situacao: 'aceito', chavePixel: null })
    await MarketingMetaWebConnection.updateOne({ companyId }, { $set: { pixel: { modo: 'existente', pixelId: '77777' } } })
    expect(await read()).toMatchObject({ situacao: 'aceito', chavePixel: null })
    expect((await deliveries())[0]).toMatchObject({ chavePixel: 'nao_se_aplica' })
  })

  it('a simulação não chama a Meta, e ativar depois não envia o que foi simulado', async () => {
    const seeded = await seed('simulacao')
    await submit(seeded, 'envio-aaaaaaaaaaaaaaaa', 1)
    await runConversionsRoutine()
    await MarketingMetaWebConnection.updateOne({ companyId }, { $set: { modo: 'transmissao', ativadaEm: new Date() } })
    await runConversionsRoutine(later(5))
    expect((await deliveries()).map((item) => [item.modo, item.situacao])).toEqual([['simulacao', 'simulado']])
    expect(mocks.send).not.toHaveBeenCalled()
  })
})
