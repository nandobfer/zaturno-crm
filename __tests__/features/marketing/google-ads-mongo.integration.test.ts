import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'

/**
 * Google Ads (ZC-98) contra um MongoDB REAL, com o Google simulado no `fetch`: reserva, envio único, resultado incerto,
 * revogação e eliminação dependem do banco. Só roda com `MONGODB_TEST_URI` (replica set); usa um banco descartável.
 */

const URI = process.env.MONGODB_TEST_URI
const HOUR = 3_600_000
const DAY = 24 * HOUR
const ago = (ms: number) => new Date(Date.now() - ms)

const mocks = vi.hoisted(() => ({ authority: true, requester: true as boolean | 'real', facts: vi.fn(), attempts: vi.fn(), recoveries: vi.fn(), processings: vi.fn() }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: vi.fn(), publishToChannels: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({ ...(await original<object>()), marketingPlanAvailability: async () => ({ available: true, reason: null }) }))
vi.mock('@/features/marketing/google-ads/services/authority', async (original) => ({ ...(await original<object>()), keepsAuthority: async () => mocks.authority }))
vi.mock('@/features/marketing/google-ads/services/context', async (original) => {
  const actual = await original<typeof import('@/features/marketing/google-ads/services/context')>()
  return { googleContext: async (company: Types.ObjectId) => ({ ...(await actual.googleContext(company)), ...(mocks.requester === 'real' ? {} : { requester: async () => mocks.requester as boolean }) }) }
})
vi.mock('@/lib/analytics/metrics', async (original) => ({ ...(await original<object>()), observeGoogleFact: mocks.facts, observeGoogleAttempt: mocks.attempts, observeGoogleRecovery: mocks.recoveries, observeGoogleProcessing: mocks.processings }))
vi.mock('@/lib/integrations/config', async (original) => ({ ...(await original<object>()), getIntegrationConfig: async () => ({ googleAdsClientId: 'cliente', googleAdsClientSecret: 'segredo' }) }))

import { encryptSecret } from '@/lib/crypto/secretBox'
import { Company } from '@/lib/db/models/Company'
import { Contact } from '@/lib/db/models/Contact'
import { Lead } from '@/lib/db/models/Lead'
import { MarketingConsent } from '@/lib/db/models/MarketingConsent'
import { MarketingConversion } from '@/lib/db/models/MarketingConversion'
import { MarketingConversionAttempt } from '@/lib/db/models/MarketingConversionAttempt'
import { MarketingConversionDelivery } from '@/lib/db/models/MarketingConversionDelivery'
import { MarketingEventVersion } from '@/lib/db/models/MarketingEventVersion'
import { MarketingEvidence } from '@/lib/db/models/MarketingEvidence'
import { MarketingGoogleConnection } from '@/lib/db/models/MarketingGoogleConnection'
import { MarketingGoogleMapping } from '@/lib/db/models/MarketingGoogleMapping'
import { MarketingGoogleRequest } from '@/lib/db/models/MarketingGoogleRequest'
import { MarketingInteraction } from '@/lib/db/models/MarketingInteraction'
import { MarketingMetaWhatsAppConnection } from '@/lib/db/models/MarketingMetaWhatsAppConnection'
import { MarketingSettings } from '@/lib/db/models/MarketingSettings'
import { MarketingSite } from '@/lib/db/models/MarketingSite'
import { MarketingSubmission } from '@/lib/db/models/MarketingSubmission'
import { Role } from '@/lib/db/models/Role'
import { User } from '@/lib/db/models/User'
import { marketingConversionsMigration } from '@/lib/db/migrations/marketing-conversions'
import { googleAdsIndexPlan, marketingGoogleAdsMigration } from '@/lib/db/migrations/marketing-google-ads'
import type { CompanyContext } from '@/lib/auth/context'
import { recordLeadEvent, type LeadEventInput } from '@/features/funnel/services/lead-access'
import { runConversionsRoutine } from '@/features/marketing/conversions/services/conversion-processor'
import { runGoogleAdsRoutine } from '@/features/marketing/google-ads/services/processor'
import { locateAction, refreshConnection } from '@/features/marketing/google-ads/services/connection-service'
import { getDelivery, retryDelivery, validateDelivery } from '@/features/marketing/google-ads/services/delivery-service'
import { activateMapping, updateMapping } from '@/features/marketing/google-ads/services/mapping-service'
import { getGoogleAds } from '@/features/marketing/google-ads/services/overview'
import { eraseContactMarketing } from '@/features/marketing/services/privacy-service'

const companyId = new Types.ObjectId()
const siteId = new Types.ObjectId()
const formId = new Types.ObjectId()
const eventoId = new Types.ObjectId()
const GCLID = 'clique-secreto'

const ctx = (userId = String(new Types.ObjectId())) =>
  ({
    companyId: String(companyId), company: { slug: 'acme' }, auth: { userId, authId: 'a', user: { nome: 'Ana' } }, can: () => true,
    scopedFilter: async () => ({ companyId }), scope: async () => ({ allowed: true, dimensions: {} }),
  }) as unknown as CompanyContext

type Call = { url: string; body: { validateOnly: boolean; events: Array<{ transactionId: string; adIdentifiers?: { gclid: string }; userData?: unknown }>; query?: string } | null }
let calls: Call[] = []
let answer: (call: Call) => Response | Promise<Response>
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const ingests = () => calls.filter((call) => call.url.endsWith('events:ingest'))

async function seedDestination(modo: 'simulacao' | 'transmissao' = 'transmissao', { ecl = false, aceita = ecl } = {}) {
  const conta = { _id: new Types.ObjectId(), contaId: '1', nome: 'Loja', gerenciadora: false, teste: false, loginId: '7', conversaoContaId: '1', autoTagging: true, termosAceitos: aceita, eclAtivo: aceita, selecionada: true }
  const acao = { _id: new Types.ObjectId(), acaoId: '9', contaId: '1', loginId: '7', nome: 'Venda', janelaDias: 30, umaPorClique: false, primaria: false }
  const connection = await MarketingGoogleConnection.create({
    companyId, rotulo: 'Conta Google', situacao: 'ativa', titularHash: 't', refreshToken: encryptSecret('refresh'), accessToken: encryptSecret('acesso'), accessVenceEm: new Date(Date.now() + HOUR), contas: [conta], acoes: [acao],
    versao: 1, createdBy: 'a', createdAt: ago(DAY), updatedBy: 'a', updatedAt: ago(DAY),
  })
  const target = { eventoId, origem: { tipo: 'sites', siteId: null, formId: null }, conexaoId: connection._id, contaId: '1', loginId: '7', acaoId: '9', ecl }
  const mapping = await MarketingGoogleMapping.create({
    companyId, ...target, contaNome: 'Loja', acaoNome: 'Venda', janelaDias: 30, modo, configuracao: 1, ativadoPor: 'a', versao: 1, vigencias: [{ ...target, configuracao: 1, modo, ativo: true, inicio: ago(DAY), fim: null }],
    createdBy: 'a', createdAt: ago(DAY), updatedBy: 'a', updatedAt: ago(DAY),
  })
  return { connection, mapping, acaoInterna: String(acao._id), contaInterna: String(conta._id) }
}

/** Lead vindo do site com clique autorizado e uma venda recém-registrada. */
async function seedSale({ consentSubmission, clique = true }: { consentSubmission?: Types.ObjectId; clique?: boolean } = {}) {
  const [contactId, leadId, submissaoId, interactionId] = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()]
  await Contact.collection.insertOne({ _id: contactId, companyId, nome: 'Ana', celular: `55419${String(leadId).replace(/\D/g, '').padEnd(8, '1').slice(-8)}`, whatsappValido: true, clientId: null } as never)
  const consents = await MarketingConsent.create(
    ['atribuicao', 'compartilhamento'].map((finalidade) => ({
      companyId, contactId, finalidade, estado: 'autorizada', fonte: 'whatsapp', textoVersao: 1, evidenciaRef: 'conversa', manifestadaEm: ago(20 * HOUR), registradaEm: ago(20 * HOUR), registradaPor: 'a', politicaVersao: 0,
      validaAte: new Date(Date.now() + 300 * DAY), ...(consentSubmission ? { submissaoId: consentSubmission } : {}),
    })),
  )
  const visita = ago(10 * HOUR)
  const venceEm = new Date(Date.now() + 300 * DAY)
  await Lead.collection.insertOne({ _id: leadId, companyId, codigo: String(leadId), etapa: 'lead', emAndamento: true, contactId, clientId: null } as never)
  await MarketingSubmission.collection.insertOne({ _id: submissaoId, companyId, siteId, formId, identificador: String(submissaoId), leadId, contactId } as never)
  await MarketingInteraction.create({
    _id: interactionId, companyId, chave: String(interactionId), leadId, contactId, canal: 'site', fonte: 'google', web: { siteId, siteNome: 'Loja', submissaoId, visitaId: 'v' }, classificacao: 'campanha_site', natureza: 'aquisicao', ocorridaEm: visita, recebidaEm: visita, processadaEm: visita,
    politicaVersao: 0, venceEm, consentId: consents[0]!._id, autorizacao: { manifestadaEm: ago(20 * HOUR), validaAte: venceEm, politicaVersao: 0 },
  } as never)
  if (clique) await MarketingEvidence.create({ companyId, interactionId, contactId, consentId: consents[0]!._id, dados: encryptSecret(JSON.stringify({ gclid: GCLID })), ocorridaEm: visita, politicaVersao: 0, venceEm })
  await recordLeadEvent({ companyId: String(companyId), leadId, tipo: 'etapa', de: 'lead', para: 'convertido', caminho: 'arrastar', userId: null, em: ago(60_000), venda: { quoteId: new Types.ObjectId(), valor: 100, moeda: 'BRL' } } as LeadEventInput)
  await runConversionsRoutine()
  return { contactId, leadId, consents }
}

const deliveries = (filter: Record<string, unknown> = {}) => MarketingConversionDelivery.find({ companyId, 'google.acaoId': '9', ...filter }).sort({ _id: 1 }).lean()
/** O que a confirmação aberta agora mostraria. */
const seen = async (id: unknown) => {
  const { validacao } = await getDelivery(ctx(), String(id))
  return { vinculoId: validacao!.vinculoId, configuracao: validacao!.configuracao }
}
/** Token vencido: `during` acontece enquanto a rotina espera a renovação, já depois da primeira avaliação. */
async function whileRenewing(during: () => unknown) {
  await MarketingGoogleConnection.updateMany({}, { $set: { accessVenceEm: ago(HOUR) } })
  answer = async ({ url }) => {
    if (!url.endsWith('/token')) return json({ requestId: 'lote' })
    await during()
    return json({ access_token: 'novo', expires_in: 3600 })
  }
}
const adsAnswer = (acoes: object[]) => ({ url, body }: Call) => {
  if (url.endsWith(':listAccessibleCustomers')) return json({ resourceNames: ['customers/1'] })
  if (body?.query?.includes('FROM customer_client')) return json({ results: [{ customerClient: { id: '1', descriptiveName: 'Loja' } }] })
  if (body?.query?.includes('FROM conversion_action')) return json({ results: acoes.map((conversionAction) => ({ conversionAction })) })
  return json({ results: [{ customer: { conversionTrackingSetting: { googleAdsConversionCustomer: 'customers/1' } } }] })
}
const dueNow = () => MarketingGoogleRequest.updateMany({}, { $set: { proximaEm: ago(1000) } })

describe.skipIf(!URI)('Google Ads no MongoDB real', () => {
  beforeAll(async () => {
    process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
    process.env.NEXT_PUBLIC_APP_URL = 'https://crm.test'
    await mongoose.connect(URI!, { dbName: `zc98_google_${Date.now()}_${process.pid}`, autoIndex: false })
    await marketingConversionsMigration.run()
    await marketingGoogleAdsMigration.run()
  })
  afterAll(async () => {
    vi.unstubAllGlobals()
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  beforeEach(async () => {
    for (const model of Object.values(mongoose.models)) await model.collection.deleteMany({})
    vi.clearAllMocks()
    mocks.authority = true
    mocks.requester = true
    calls = []
    answer = () => json({ requestId: 'lote-1' })
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const call: Call = { url: String(url), body: init?.body && !String(url).endsWith('/token') ? JSON.parse(String(init.body)) : null }
      calls.push(call)
      return answer(call)
    })
    await MarketingSettings.create({ companyId, ativo: true, ativadoEm: ago(30 * DAY), finalidades: ['atribuicao', 'compartilhamento'], textos: [], versao: 1 })
    await MarketingEventVersion.create({ companyId, definitionId: eventoId, versao: 1, nome: 'Venda', acontecimento: 'venda', referencia: null, ativo: true, inicio: ago(DAY), fim: null, autor: 'a' })
  })

  it('a migração cria os índices e repete sem erro', async () => {
    await marketingGoogleAdsMigration.run()
    for (const { model, specs } of googleAdsIndexPlan()) {
      const keys = (await model.collection.listIndexes().toArray()).map((index) => JSON.stringify(index.key))
      for (const spec of specs) expect(keys).toContain(JSON.stringify(spec.key))
    }
  })

  it('em simulação nada sai do CRM', async () => {
    await seedDestination('simulacao')
    await seedSale()
    await runGoogleAdsRoutine()
    expect((await deliveries())[0]).toMatchObject({ modo: 'simulacao', situacao: 'simulado', impedimentos: [] })
    expect(calls).toEqual([])
  })

  it('envia uma vez, acompanha o lote e guarda o resultado sem o clique nem o protocolo abertos', async () => {
    await seedDestination()
    await seedSale()
    await Promise.all([runGoogleAdsRoutine(), runGoogleAdsRoutine()])
    await runGoogleAdsRoutine()
    expect(ingests()).toHaveLength(1)
    expect(ingests()[0]!.body).toMatchObject({ validateOnly: false, events: [{ adIdentifiers: { gclid: GCLID }, conversionValue: 100, currency: 'BRL' }] })
    expect((await deliveries())[0]).toMatchObject({ situacao: 'aceito' })
    answer = () => json({ requestStatusPerDestination: [{ requestStatus: 'SUCCESS' }] })
    await dueNow()
    await runGoogleAdsRoutine()
    expect((await deliveries())[0]).toMatchObject({ situacao: 'processado' })
    const stored = JSON.stringify([await deliveries(), await MarketingGoogleRequest.find().lean()])
    expect(stored).not.toContain(GCLID)
    expect(stored).not.toContain('lote-1')
  })

  it('sem confirmação do Google o envio fica incerto e só repete com a conferência da pessoa, com a mesma identidade', async () => {
    await seedDestination()
    await seedSale()
    answer = () => Promise.reject(new Error('timeout'))
    await runGoogleAdsRoutine()
    await runGoogleAdsRoutine()
    const [delivery] = await deliveries()
    expect(delivery).toMatchObject({ situacao: 'incerto', google: { motivo: 'sem_confirmacao' } })
    expect(ingests()).toHaveLength(1)
    await expect(retryDelivery(ctx(), String(delivery!._id), { confirmarIncerto: false })).rejects.toMatchObject({ code: 'MARKETING_GOOGLE_UNCERTAIN' })
    answer = () => json({ requestId: 'lote-2' })
    await retryDelivery(ctx(), String(delivery!._id), { confirmarIncerto: true, tentativa:(await getDelivery(ctx(), String(delivery!._id))).tentativa })
    await runGoogleAdsRoutine()
    const [first, second] = ingests()
    expect(second!.body!.events[0]!.transactionId).toBe(first!.body!.events[0]!.transactionId)
  })

  it('processo parado depois da chamada vira incerto, nunca um segundo envio', async () => {
    await seedDestination()
    await seedSale()
    await runGoogleAdsRoutine()
    await MarketingGoogleRequest.updateMany({}, { $set: { estado: 'transmitindo', protocolo: null, proximaEm: ago(1000) } })
    await runGoogleAdsRoutine()
    expect((await deliveries())[0]).toMatchObject({ situacao: 'incerto' })
    expect(ingests()).toHaveLength(1)
  })

  it('lote recusado por um item isola o culpado e envia os demais', async () => {
    await seedDestination()
    await seedSale()
    await seedSale()
    answer = ({ body }) => (body!.events.length > 1 ? json({ error: { status: 'INVALID_ARGUMENT', details: [{ fieldViolations: [{ field: 'events[0].event_timestamp' }] }] } }, 400) : json({ requestId: 'lote' }))
    await runGoogleAdsRoutine()
    await runGoogleAdsRoutine()
    expect((await deliveries()).map((item) => item.situacao).sort()).toEqual(['aceito', 'falha'])
  })

  it('autorização dada em outro formulário não libera o clique', async () => {
    await seedDestination()
    await seedSale({ consentSubmission: new Types.ObjectId() })
    await runGoogleAdsRoutine()
    expect((await deliveries())[0]).toMatchObject({ situacao: 'bloqueado' })
    expect(calls).toEqual([])
  })

  it('autorização encerrada ou quem ativou sem permissão: nada é enviado', async () => {
    const { mapping } = await seedDestination()
    const { consents } = await seedSale()
    await MarketingConsent.updateMany({ _id: { $in: consents.map((item) => item._id) } }, { $set: { estado: 'revogada' } })
    await runGoogleAdsRoutine()
    expect((await deliveries())[0]).toMatchObject({ situacao: 'bloqueado' })
    mocks.authority = false
    await seedSale()
    await runGoogleAdsRoutine()
    expect((await deliveries())[1]).toMatchObject({ situacao: 'bloqueado', impedimentos: ['autoridade_ausente'] })
    expect(await MarketingGoogleMapping.findById(mapping._id).lean()).toMatchObject({ problema: 'autoridade_ausente' })
    expect(calls).toEqual([])
  })

  it('validar não registra lote, libera a ativação, e mudar o destino volta à simulação', async () => {
    const { mapping, connection, acaoInterna } = await seedDestination('simulacao')
    await seedSale()
    await runGoogleAdsRoutine()
    const id = String(mapping._id)
    await expect(activateMapping(ctx(), id, { versao: 1, configuracao: 1 })).rejects.toMatchObject({ code: 'MARKETING_GOOGLE_NOT_VALIDATED' })
    answer = () => json({})
    const simulated = (await deliveries())[0]!._id
    const { id: validation } = await validateDelivery(ctx(), String(simulated), await seen(simulated))
    await runGoogleAdsRoutine()
    expect(ingests().map((call) => call.body!.validateOnly)).toEqual([true])
    expect(await MarketingConversionDelivery.findById(validation).lean()).toMatchObject({ modo: 'validacao_externa', situacao: 'validado' })
    expect(await MarketingGoogleRequest.countDocuments()).toBe(0)
    await activateMapping(ctx(), id, { versao: 1, configuracao: 1 })
    expect(await MarketingGoogleMapping.findById(id).lean()).toMatchObject({ modo: 'transmissao', versao: 2 })
    // O que aconteceu antes da ativação continua simulado.
    await runGoogleAdsRoutine()
    expect(ingests()).toHaveLength(1)
    const target = { conexaoId: String(connection._id), acaoId: acaoInterna, ecl: false }
    await updateMapping(ctx(), id, { versao: 2, origem: { tipo: 'sites', siteId: null, formId: null }, ...target })
    expect(await MarketingGoogleMapping.findById(id).lean()).toMatchObject({ modo: 'transmissao', versao: 2 })
    await MarketingSite.collection.insertOne({ _id: siteId, companyId, nome: 'Loja' } as never)
    await updateMapping(ctx(), id, { versao: 2, origem: { tipo: 'site', siteId: String(siteId), formId: null }, ...target })
    expect(await MarketingGoogleMapping.findById(id).lean()).toMatchObject({ modo: 'simulacao', configuracao: 2, validada: null, ativadoPor: null })
  })

  it('a validação vale só para o destino confirmado: trocar o vínculo antes do clique ou depois de aceitar não envia nada', async () => {
    const { mapping, connection, acaoInterna } = await seedDestination('simulacao')
    await seedSale()
    await runGoogleAdsRoutine()
    await MarketingSite.collection.insertOne({ _id: siteId, companyId, nome: 'Loja' } as never)
    const delivery = String((await deliveries())[0]!._id)
    const destination = { conexaoId: String(connection._id), acaoId: acaoInterna, ecl: false }
    const opened = await seen(delivery)
    await updateMapping(ctx(), String(mapping._id), { versao: 1, origem: { tipo: 'site', siteId: String(siteId), formId: null }, ...destination })
    await expect(validateDelivery(ctx(), delivery, opened)).rejects.toMatchObject({ code: 'MARKETING_GOOGLE_CONFLICT' })
    const { id } = await validateDelivery(ctx(), delivery, await seen(delivery))
    await updateMapping(ctx(), String(mapping._id), { versao: 2, origem: { tipo: 'sites', siteId: null, formId: null }, ...destination })
    await runGoogleAdsRoutine()
    expect(await MarketingConversionDelivery.findById(id).lean()).toMatchObject({ situacao: 'bloqueado', impedimentos: ['vinculo_alterado'] })
    expect(calls).toEqual([])
  })

  it.each([
    ['quem ativou perde a permissão', () => void (mocks.authority = false)],
    ['o compartilhamento é desligado', () => MarketingSettings.updateOne({ companyId }, { $set: { finalidades: ['atribuicao'] } })],
  ])('%s enquanto o token é renovado: nada é enviado', async (_name, during) => {
    await seedDestination()
    await seedSale()
    await whileRenewing(during)
    await runGoogleAdsRoutine()
    await runGoogleAdsRoutine()
    expect(calls.some((call) => call.url.endsWith('/token'))).toBe(true)
    expect(ingests()).toEqual([])
    expect((await deliveries())[0]).toMatchObject({ situacao: 'bloqueado' })
  })

  it('quem pediu a validação perde o perfil durante a espera: nada é enviado e o vínculo não é culpado', async () => {
    mocks.requester = 'real'
    const { mapping } = await seedDestination('simulacao')
    await seedSale()
    await runGoogleAdsRoutine()
    const [roleId, userId] = [new Types.ObjectId(), new Types.ObjectId()]
    await Company.collection.insertOne({ _id: companyId, slug: 'acme', nome: 'Acme', ativa: true, cores: { primaria: '#000000' } } as never)
    await Role.collection.insertOne({ _id: roleId, companyId: null, slug: 'gestor', nome: 'Gestor', permissoes: ['marketing.manage_sends', 'funnel.view'], escopos: [], ativo: true } as never)
    const grant = (roles: string[]) => User.collection.updateOne({ _id: userId }, { $set: { authId: String(userId), nome: 'Ana', ativo: true, atribuicao: { roles, extra: { empresas: [] } } } }, { upsert: true })
    await grant([String(roleId)])
    const delivery = (await deliveries())[0]!._id
    const ask = async () => (await validateDelivery(ctx(String(userId)), String(delivery), await seen(delivery))).id
    answer = () => json({})
    const id = await ask()
    await runGoogleAdsRoutine()
    expect(await MarketingConversionDelivery.findById(id).lean()).toMatchObject({ situacao: 'validado', google: { solicitadoPor: String(userId) } })
    await ask()
    await whileRenewing(() => grant([]))
    await runGoogleAdsRoutine()
    expect(ingests()).toHaveLength(1)
    expect(await MarketingConversionDelivery.findById(id).lean()).toMatchObject({ situacao: 'bloqueado', impedimentos: ['autoridade_ausente'] })
    expect(await MarketingGoogleMapping.findById(mapping._id).lean()).toMatchObject({ problema: null })
  })

  it.each([1, 2])('lote recusado e interrompido na gravação %i não perde itens: a rotina o recupera inteiro', async (failing) => {
    await seedDestination()
    await seedSale()
    await seedSale()
    answer = () => {
      const create = MarketingConversionAttempt.create.bind(MarketingConversionAttempt)
      let writes = 0
      vi.spyOn(MarketingConversionAttempt, 'create').mockImplementation(((...args: Parameters<typeof create>) => (++writes === failing ? Promise.reject(new Error('processo parado')) : create(...args))) as never)
      return json({ error: { status: 'INVALID_ARGUMENT', details: [{ fieldViolations: [{ field: 'events[0].event_timestamp' }] }] } }, 400)
    }
    await runGoogleAdsRoutine()
    vi.restoreAllMocks()
    expect((await deliveries()).map((item) => item.situacao)).toEqual(['enviado', 'enviado'])
    expect(await MarketingGoogleRequest.findOne().lean()).toMatchObject({ estado: 'transmitindo' })
    await dueNow()
    await runGoogleAdsRoutine()
    expect((await deliveries()).map((item) => item.situacao)).toEqual(['incerto', 'incerto'])
    expect(await MarketingGoogleRequest.findOne().lean()).toMatchObject({ estado: 'incerta' })
  })

  it('a conta deixou de aceitar dados do contato: o telefone sai do envio com clique e, sem clique, o envio é bloqueado', async () => {
    const { connection } = await seedDestination('transmissao', { ecl: true })
    await seedSale()
    await runGoogleAdsRoutine()
    expect(ingests()[0]!.body!.events[0]!.userData).toBeTruthy()
    await MarketingGoogleConnection.updateOne({ _id: connection._id }, { $set: { 'contas.0.eclAtivo': false } })
    await seedSale()
    await runGoogleAdsRoutine()
    expect(ingests()[1]!.body!.events[0]).toMatchObject({ adIdentifiers: { gclid: GCLID } })
    expect(ingests()[1]!.body!.events[0]!.userData).toBeUndefined()
    await seedSale({ clique: false })
    await runGoogleAdsRoutine()
    expect(ingests()).toHaveLength(2)
    expect((await deliveries())[2]).toMatchObject({ situacao: 'bloqueado', impedimentos: ['termos_pendentes'] })
  })

  it('a ação virou primária depois de aberta a confirmação: a ativação antiga é recusada', async () => {
    const { mapping, connection } = await seedDestination('simulacao')
    const id = String(mapping._id)
    await MarketingGoogleMapping.updateOne({ _id: id }, { $set: { validada: { configuracao: 1, em: new Date() } } })
    const acao = { id: '9', name: 'Venda', clickThroughLookbackWindowDays: '30' }
    answer = adsAnswer([acao])
    await refreshConnection(ctx(), String(connection._id))
    expect(await MarketingGoogleMapping.findById(id).lean()).toMatchObject({ versao: 1, primaria: false })
    answer = adsAnswer([{ ...acao, primaryForGoal: true }])
    await refreshConnection(ctx(), String(connection._id))
    await expect(activateMapping(ctx(), id, { versao: 1, configuracao: 1 })).rejects.toMatchObject({ code: 'MARKETING_GOOGLE_CONFLICT' })
    expect(await MarketingGoogleMapping.findById(id).lean()).toMatchObject({ versao: 2, primaria: true, modo: 'simulacao' })
    await activateMapping(ctx(), id, { versao: 2, configuracao: 1 })
  })

  it('a leitura das contas grava a ação primária durante a ativação: 409 e o modo não muda', async () => {
    const { mapping, connection } = await seedDestination('simulacao')
    const id = String(mapping._id)
    await MarketingGoogleMapping.updateOne({ _id: id }, { $set: { validada: { configuracao: 1, em: new Date() } } })
    const write = MarketingGoogleConnection.updateOne.bind(MarketingGoogleConnection)
    // A ativação já leu a ação secundária e vai gravar; a leitura das contas chega primeiro à conexão, ainda sem o vínculo.
    const spy = vi.spyOn(MarketingGoogleConnection, 'updateOne').mockImplementationOnce(((...args: Parameters<typeof write>) =>
      write({ _id: connection._id }, { $set: { 'acoes.0.primaria': true }, $inc: { versao: 1 } }).then(() => write(...args))) as never)
    await expect(activateMapping(ctx(), id, { versao: 1, configuracao: 1 })).rejects.toMatchObject({ code: 'MARKETING_GOOGLE_CONFLICT' })
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
    expect(await MarketingGoogleConnection.findById(connection._id).lean()).toMatchObject({ versao: 2, usos: 0 })
    expect(await MarketingGoogleMapping.findById(id).lean()).toMatchObject({ versao: 1, modo: 'simulacao', ativadoEm: null })
  })

  it('localizar uma ação preserva o diagnóstico dos vínculos: das outras e, nela, o que não foi consultado', async () => {
    const { mapping, connection, contaInterna } = await seedDestination('simulacao')
    const id = String(connection._id)
    const problem = async () => (await MarketingGoogleMapping.findById(mapping._id).lean())!.problema
    const flag = (problema: string) => MarketingGoogleMapping.updateOne({ _id: mapping._id }, { $set: { problema } })
    const locate = (acaoGoogleId: string) => {
      answer = adsAnswer([{ id: acaoGoogleId, name: 'Venda', clickThroughLookbackWindowDays: '30', status: 'ENABLED', type: 'UPLOAD_CLICKS' }])
      return locateAction(ctx(), id, { contaId: contaInterna, acaoGoogleId })
    }
    for (const problema of ['termos_pendentes', 'destino_recusado']) {
      await flag(problema)
      await locate('55')
      expect(await problem()).toBe(problema)
    }
    await locate('9')
    expect(await problem()).toBeNull()
    await flag('termos_pendentes')
    await locate('9')
    expect(await problem()).toBe('termos_pendentes')
    expect(await MarketingGoogleConnection.findById(id).lean()).toMatchObject({ atualizadaEm: null })
  })

  it('localizar pelo ID do Google acrescenta a ação conferida e recusa conta não usada', async () => {
    const { connection, contaInterna, acaoInterna } = await seedDestination('simulacao')
    const id = String(connection._id)
    answer = adsAnswer([{ id: '55', name: 'Venda', status: 'ENABLED', type: 'UPLOAD_CLICKS' }])
    const located = await locateAction(ctx(), id, { contaId: contaInterna, acaoGoogleId: '55' })
    const stored = (await MarketingGoogleConnection.findById(id).lean())!
    expect(stored.acoes.map((item) => String(item._id)).sort()).toEqual([acaoInterna, located].sort())
    expect(stored.acoes.find((item) => String(item._id) === located)).toMatchObject({ acaoId: '55', contaId: '1' })
    calls = []
    await expect(locateAction(ctx(), id, { contaId: String(new Types.ObjectId()), acaoGoogleId: '55' })).rejects.toMatchObject({ code: 'MARKETING_GOOGLE_ACCOUNT' })
    expect(calls).toEqual([])
  })

  it.each([1, 2])('aceite interrompido na gravação do item %i: a rotina recupera o resultado pelo protocolo original, sem reenviar', async (failing) => {
    await seedDestination()
    await seedSale()
    await seedSale()
    answer = () => {
      const create = MarketingConversionAttempt.create.bind(MarketingConversionAttempt)
      let writes = 0
      vi.spyOn(MarketingConversionAttempt, 'create').mockImplementation(((...args: Parameters<typeof create>) => (++writes === failing ? Promise.reject(new Error('processo parado')) : create(...args))) as never)
      return json({ requestId: 'protocolo-original', fieldWarnings: [{}] })
    }
    await runGoogleAdsRoutine()
    vi.restoreAllMocks()
    expect((await deliveries()).map((item) => item.situacao)).toEqual(failing === 1 ? ['enviado', 'enviado'] : ['aceito', 'enviado'])
    expect(await MarketingGoogleRequest.findOne().lean()).toMatchObject({ estado: 'processando', protocolo: expect.anything(), aceitoEm: expect.any(Date) })
    // Quarenta minutos depois: a duração do envio continua terminando no aceite.
    const back = 40 * 60_000
    await MarketingGoogleRequest.updateMany({}, { $set: { em: ago(back + 1000), aceitoEm: ago(back), proximaEm: ago(1000) } })
    await MarketingConversionDelivery.updateMany({ companyId }, { $set: { 'google.tentativaEm': ago(back + 5000) } })
    calls = []
    answer = () => json({ requestStatusPerDestination: [{ requestStatus: 'SUCCESS' }] })
    await runGoogleAdsRoutine()
    await runGoogleAdsRoutine()
    expect(calls.map(({ url }) => url)).toEqual([expect.stringContaining('requestId=protocolo-original')])
    const done = await deliveries()
    expect(done.map((item) => item.situacao)).toEqual(['processado', 'processado'])
    for (const { _id, google } of done) {
      expect(google!.avisos).toContain('aviso_do_lote')
      expect((await MarketingConversionAttempt.find({ deliveryId: _id }).sort({ numero: 1 }).lean()).map((item) => item.resultado)).toEqual(['aceito', 'processado'])
    }
    expect(await MarketingGoogleRequest.findOne().lean()).toMatchObject({ estado: 'concluida' })
    expect(mocks.attempts.mock.calls.map(([result]) => result)).toEqual(['aceito', 'aceito'])
    for (const [, seconds] of mocks.attempts.mock.calls) expect(seconds).toBeLessThan(10)
    expect(mocks.processings.mock.calls).toEqual([['processado'], ['processado']])
  })

  it('acompanhar um lote não examina as outras entregas da empresa', async () => {
    await seedDestination()
    await seedSale()
    await runGoogleAdsRoutine()
    const { _id, ...copy } = (await deliveries())[0]!
    await MarketingConversionDelivery.collection.insertMany(Array.from({ length: 200 }, () => ({ ...copy, _id: new Types.ObjectId(), conversionId: new Types.ObjectId(), situacao: 'processado', google: { ...copy.google, requestId: new Types.ObjectId() } })) as never)
    const db = mongoose.connection.db!
    await db.command({ profile: 2 })
    try {
      for (const requestStatus of ['PROCESSING', 'SUCCESS']) {
        answer = () => json({ requestStatusPerDestination: [{ requestStatus }] })
        await dueNow()
        await runGoogleAdsRoutine()
      }
    } finally {
      await db.command({ profile: 0 })
    }
    expect(await MarketingConversionDelivery.findById(_id).lean()).toMatchObject({ situacao: 'processado' })
    const operations = await db.collection('system.profile').find({ ns: `${db.databaseName}.${MarketingConversionDelivery.collection.name}` }).toArray()
    const byBatch = operations.filter(({ command }) => 'google.requestId' in (command?.filter ?? command?.q ?? command?.query ?? {}))
    expect(byBatch.length).toBeGreaterThanOrEqual(4)
    for (const { docsExamined } of byBatch) expect(docsExamined).toBeLessThanOrEqual(1)
  })

  it('mede cada tentativa; a venda conta uma vez, e o sucesso depois do incerto é recuperação, inclusive em nova revisão', async () => {
    await seedDestination()
    await seedSale()
    answer = () => json({ error: { status: 'UNAVAILABLE' } }, 503)
    await runGoogleAdsRoutine()
    expect(mocks.attempts.mock.calls).toEqual([['aguardando', expect.any(Number)]])
    expect(mocks.facts).not.toHaveBeenCalled()
    await MarketingConversionDelivery.updateMany({}, { $set: { 'marketing.proximaEm': ago(1000) } })
    answer = () => Promise.reject(new Error('timeout'))
    await runGoogleAdsRoutine()
    expect(mocks.facts.mock.calls).toEqual([['incerto']])
    const [delivery] = await deliveries()
    const succeed = async () => {
      answer = ({ url }) => json(url.includes('requestStatus') ? { requestStatusPerDestination: [{ requestStatus: 'SUCCESS' }] } : { requestId: 'lote' })
      await runGoogleAdsRoutine()
      await dueNow()
      await runGoogleAdsRoutine()
    }
    await retryDelivery(ctx(), String(delivery!._id), { confirmarIncerto: true, tentativa:(await getDelivery(ctx(), String(delivery!._id))).tentativa })
    await succeed()
    expect(mocks.recoveries).toHaveBeenCalledTimes(1)
    // Nova revisão da mesma venda no mesmo destino.
    const { _id, google, marketing, ...copy } = (await deliveries())[0]!
    void _id
    await MarketingConversion.updateOne({ _id: copy.conversionId }, { $set: { revisao: 2 } })
    await MarketingConversionDelivery.create({ ...copy, revisao: 2, situacao: 'pendente', concluidaEm: null, google: { ...google, requestId: null, posicao: null }, marketing: { ...marketing, estado: 'pendente', proximaEm: ago(1000) } })
    await succeed()
    expect((await deliveries({ revisao: 2 }))[0]).toMatchObject({ situacao: 'processado' })
    expect(mocks.facts).toHaveBeenCalledTimes(1)
    expect(mocks.recoveries).toHaveBeenCalledTimes(1)
    expect(mocks.attempts.mock.calls.map(([result]) => result)).toEqual(['aguardando', 'incerto', 'aceito', 'aceito'])
    expect(mocks.processings.mock.calls).toEqual([['processado'], ['processado']])
  })

  it('a mesma venda gera entregas independentes para o CRM, o Google e a Meta', async () => {
    await seedDestination('transmissao')
    const metaId = new Types.ObjectId()
    await MarketingMetaWhatsAppConnection.collection.insertOne({ _id: metaId, companyId, modo: 'simulacao', ativadaEm: null, datasetId: '77', contaAnuncios: '55', whatsappNumberId: new Types.ObjectId(), mapeamentos: [{ eventoMeta: 'Purchase', definitionId: eventoId, desde: ago(DAY), ate: null }] } as never)
    await seedSale()
    const all = await MarketingConversionDelivery.find({ companyId }).lean()
    expect(all).toHaveLength(3)
    expect(new Set(all.map((item) => item.destino)).size).toBe(3)
    const google = all.find((item) => item.google)!
    const meta = all.find((item) => item.conexaoId)!
    expect(google).toMatchObject({ modo: 'transmissao', google: { acaoId: '9' } })
    expect(meta).toMatchObject({ modo: 'simulacao', conexaoId: metaId, eventoMeta: 'Purchase' })
    await runGoogleAdsRoutine()
    expect(ingests()).toHaveLength(1)
    expect(await MarketingConversionDelivery.findById(meta._id).lean()).toMatchObject({ situacao: meta.situacao })
  })

  it('eliminar os dados do contato apaga as entregas e só desfaz a ligação no lote', async () => {
    await seedDestination()
    const { contactId } = await seedSale()
    await runGoogleAdsRoutine()
    await eraseContactMarketing(ctx(), String(contactId))
    expect(await deliveries()).toEqual([])
    expect((await MarketingGoogleRequest.findOne().lean())!.itens).toEqual([{ posicao: 0, deliveryId: null }])
  })

  it('a leitura da tela não devolve token nem identificador do Google', async () => {
    const { connection } = await seedDestination()
    await MarketingGoogleConnection.updateOne({ _id: connection._id }, { $set: { 'acoes.0.contaId': '1234567890' } })
    const dto = JSON.stringify(await getGoogleAds(ctx()))
    for (const secret of ['1234567890', 'refreshToken', 'accessToken', 'titularHash']) expect(dto).not.toContain(secret)
  })
})
