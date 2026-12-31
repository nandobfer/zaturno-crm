import { createHash, randomBytes } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'
import { NextRequest } from 'next/server'

/**
 * Sites e formulários (ZC-94) contra um MongoDB REAL, pelas rotas públicas: a unicidade do envio, a retomada e a
 * revogação dependem do banco. Só roda com `MONGODB_TEST_URI` (replica set); usa um banco descartável e apaga-o ao final.
 */

const URI = process.env.MONGODB_TEST_URI
const DAY = 86_400_000
const ORIGIN = 'https://www.acme.com.br'

const mocks = vi.hoisted(() => ({ companyId: '', collection: true, ctx: null as unknown, onPlan: null as null | (() => Promise<unknown>), afterCommit: null as null | (() => Promise<unknown>) }))
vi.mock('@/lib/db/transaction', async (original) => {
  const actual = await original<typeof import('@/lib/db/transaction')>()
  return {
    ...actual,
    inTransaction: async (run: Parameters<typeof actual.inTransaction>[0]) => {
      const hook = mocks.afterCommit
      mocks.afterCommit = null
      const result = await actual.inTransaction(run)
      await hook?.()
      return result
    },
  }
})
vi.mock('@/lib/auth/server', async (original) => ({ ...(await original<object>()), findActiveCompanyBySlug: async (slug: string) => (slug === 'acme' ? { id: mocks.companyId, slug } : null), requireCompany: async () => mocks.ctx }))
vi.mock('@/lib/auth/terms', () => ({ assertTermsAccepted: vi.fn() }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: vi.fn(), publishToChannels: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({
  ...(await original<object>()),
  marketingPlanAvailability: async () => {
    await mocks.onPlan?.()
    return { available: true, reason: null }
  },
  isCollectionEnabled: async () => mocks.collection,
}))

import { Client } from '@/lib/db/models/Client'
import { Contact } from '@/lib/db/models/Contact'
import { Lead } from '@/lib/db/models/Lead'
import { MarketingConsent } from '@/lib/db/models/MarketingConsent'
import { MarketingEvidence } from '@/lib/db/models/MarketingEvidence'
import { MarketingForm } from '@/lib/db/models/MarketingForm'
import { MarketingInteraction } from '@/lib/db/models/MarketingInteraction'
import { MarketingRateBucket } from '@/lib/db/models/MarketingRateBucket'
import { MarketingSettings } from '@/lib/db/models/MarketingSettings'
import { MarketingSite } from '@/lib/db/models/MarketingSite'
import { MarketingSubmission } from '@/lib/db/models/MarketingSubmission'
import { MarketingTransfer } from '@/lib/db/models/MarketingTransfer'
import { MarketingWebConversionEvidence } from '@/lib/db/models/MarketingWebConversionEvidence'
import { matchData, type StoredSignals } from '@/features/marketing/conversions/destinations/meta-web/signals'
import type { CompanyContext } from '@/lib/auth/context'
import { marketingOriginMigration } from '@/lib/db/migrations/marketing-origin'
import { marketingSitesMigration, siteIndexPlan } from '@/lib/db/migrations/marketing-sites'
import { GET as getConfig } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/config/route'
import { POST as postConsent } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/consentimento/route'
import { POST as postRevoke } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/consentimento/revogar/route'
import { POST as postCapture } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/formularios/[formId]/captura/route'
import { POST as postSubmission } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/formularios/[formId]/submissoes/route'
import { POST as postDiagnostic } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/diagnostico/route'
import { POST as postTransfer } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/transferencia/route'
import { POST as postRedeem } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/transferencia/resgatar/route'
import { DELETE as revokeCredentialRoute, POST as issueCredentialRoute } from '@/app/api/[slug]/marketing/sites/[siteId]/credential/route'
import { POST as confirmCredentialRoute } from '@/app/api/[slug]/marketing/sites/[siteId]/credential/confirmation/route'
import { decryptSecret } from '@/lib/crypto/secretBox'
import { revokeConsent } from '@/features/marketing/services/consent-service'
import { eraseContactMarketing } from '@/features/marketing/services/privacy-service'
import { getRetentionPolicy } from '@/features/marketing/services/policy-service'
import { resolvePending } from '@/features/marketing/sites/services/pending-service'
import { recoverSubmissions } from '@/features/marketing/sites/services/recovery-service'
import { hashCredential } from '@/features/marketing/sites/services/signing'
import { getSite } from '@/features/marketing/sites/services/site-query'

const companyId = new Types.ObjectId()
const siteId = new Types.ObjectId()
const CREDENTIAL = 'zms_credencial-de-teste'
const PHONE = '(45) 99988-7766'
const FIELDS = { nome: 'Maria Souza', celular: PHONE }

const ctx = () =>
  ({
    companyId: String(companyId), auth: { userId: String(new Types.ObjectId()), authId: 'a', user: { nome: 'Ana' } }, can: () => true,
    scopedFilter: async () => ({ companyId }), scope: async () => ({ allowed: true, dimensions: {} }),
  }) as unknown as CompanyContext

type Handler = (req: NextRequest, context: { params: Promise<never> }) => Promise<Response>
async function call(handler: unknown, body?: unknown, headers: Record<string, string> = { origin: ORIGIN }, params: Record<string, string> = {}) {
  const req = new NextRequest('https://crm.test/api/entrada', { method: body === undefined ? 'GET' : 'POST', headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const response = await (handler as Handler)(req, { params: Promise.resolve({ slug: 'acme', siteId: 'site-publico', formId: 'contato', ...params } as never) })
  return { status: response.status, headers: response.headers, body: response.status === 204 ? null : await response.json() }
}
const session = async () => (await call(getConfig)).body.data.sessao as string
const configWith = async (query: string) => {
  const response = await (getConfig as unknown as Handler)(new NextRequest(`https://crm.test/api/entrada${query}`, { headers: { origin: ORIGIN } }), { params: Promise.resolve({ slug: 'acme', siteId: 'site-publico' } as never) })
  return (await response.json()).data.sessao as string
}
const consent = async (extra: Record<string, unknown> = {}) =>
  (await call(postConsent, { sessao: await session(), atribuicao: true, textos: { atribuicao: 1 }, referencia: 'cmp-1', ...extra })).body.data as { comprovante: string; manifestacaoId: string; manifestadaEm: string }
const visit = (id: string, campaign: string, offsetMs = 0, extra: Record<string, unknown> = {}) => ({ id, em: new Date(Date.now() + offsetMs).toISOString(), pagina: '/oferta', utm: { source: 'google', medium: 'cpc', campaign, id: `ID-${campaign}` }, cliques: { gclid: `clique-${campaign}` }, ...extra })
const capture = async (submissaoId: string, extra: Record<string, unknown> = {}) => call(postCapture, { sessao: await session(), submissaoId, campos: FIELDS, ...extra })
const submit = (submissaoId: string, extra: Record<string, unknown> = {}) => call(postSubmission, { submissaoId, campos: FIELDS, ...extra }, { authorization: `Bearer ${CREDENTIAL}` })
const saved = (identificador: string) => MarketingSubmission.findOne({ companyId, identificador }).lean()
const counts = async () => ({ leads: await Lead.countDocuments({ companyId }), contatos: await Contact.countDocuments({ companyId }) })
const ID = (letter: string) => letter.repeat(20)

async function seedContact(extra: Record<string, unknown> = {}) {
  const _id = new Types.ObjectId()
  await Contact.collection.insertOne({ _id, companyId, nome: 'Maria', celular: '5545999887766', clientId: null, optOutEm: null, arquivadoEm: null, ...extra } as never)
  return _id
}

describe.skipIf(!URI)('formulários dos sites no MongoDB real', () => {
  beforeAll(async () => {
    process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
    mocks.companyId = String(companyId)
    await mongoose.connect(URI!, { dbName: `zc94_sites_${Date.now()}_${process.pid}`, autoIndex: false })
    await marketingOriginMigration.run()
    await marketingSitesMigration.run()
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  beforeEach(async () => {
    mocks.collection = true
    mocks.onPlan = null
    mocks.afterCommit = null
    for (const model of Object.values(mongoose.models)) await model.collection.deleteMany({})
    const now = new Date()
    const audit = { versao: 1, createdBy: 'a', updatedBy: 'a', createdAt: now, updatedAt: now }
    await MarketingSettings.create({ companyId, ativo: true, ativadoEm: now, finalidades: ['atribuicao', 'compartilhamento'], textos: [{ versao: 1, finalidade: 'atribuicao', texto: 'Autoriza?', criadoEm: now, criadoPor: 'a' }], versao: 1 })
    await MarketingSite.create({ _id: siteId, companyId, publicId: 'site-publico', nome: 'Site', origens: [ORIGIN], ativo: true, credencial: { prefixo: 'zms_cred', hash: hashCredential(CREDENTIAL), criadaEm: now, criadaPor: 'a' }, ...audit })
    await MarketingForm.create({ companyId, siteId, identificador: 'contato', nome: 'Contato', confirmacao: 'evento', mapeamento: { nome: 'nome', celular: 'fone' }, etapa: 'lead', ativo: true, ...audit })
  })

  it('a migração cria os índices e repete sem erro', async () => {
    await marketingSitesMigration.run()
    for (const { model, specs } of siteIndexPlan()) {
      const keys = (await model.collection.listIndexes().toArray()).map((index) => JSON.stringify(index.key))
      for (const spec of specs) expect(keys, model.modelName).toContain(JSON.stringify(spec.key))
    }
  })

  it('envio do site cria contato, oportunidade e origem; os sinais ficam cifrados', async () => {
    const proof = await consent()
    const response = await capture(ID('a'), { atribuicao: { comprovante: proof.comprovante, visitas: [visit('visita-01', 'verao', 1), visit('visita-02', 'outono', 2)] } })
    expect([response.status, response.body]).toEqual([202, { success: true, data: { recebido: true, complemento: expect.any(String) } }])
    expect(await counts()).toEqual({ leads: 1, contatos: 1 })
    const [submission, lead] = [await saved(ID('a')), await Lead.findOne({ companyId }).lean()]
    expect(submission).toMatchObject({ estado: 'concluida', criado: true, dados: null, atribuicao: { estado: 'feita', dados: null } })
    expect(String(lead?.submissaoOrigemId)).toBe(String(submission?._id))
    const interactions = await MarketingInteraction.find({ companyId }).sort({ ocorridaEm: 1 }).lean()
    expect(interactions.map((item) => [item.classificacao, item.natureza, item.campanha?.nome, item.campanha?.id])).toEqual([['campanha_site', 'aquisicao', 'verao', 'ID-verao'], ['campanha_site', 'aquisicao', 'outono', 'ID-outono']])
    expect(String(lead?.origemMarketing?.ultima?.interacaoId)).toBe(String(interactions[1]!._id))
    expect(interactions.map((item) => [item.canal, String(item.web?.submissaoId), item.vinculo ?? null])).toEqual(Array(2).fill(['site', String(submission?._id), null]))
    expect(JSON.stringify([interactions, await MarketingEvidence.find({ companyId }).lean()])).not.toContain('clique-')
  })

  it('o mesmo envio repetido, simultâneo e pelos dois canais gera uma oportunidade só', async () => {
    const statuses = await Promise.all([capture(ID('b')), capture(ID('b')), submit(ID('b')), submit(ID('b'))])
    expect(statuses.map((item) => item.status)).toEqual([202, 202, 202, 202])
    await recoverSubmissions(await getRetentionPolicy(), new Date(Date.now() + 10 * 60_000))
    expect(await counts()).toEqual({ leads: 1, contatos: 1 })
    expect(await MarketingSubmission.countDocuments({ companyId })).toBe(1)
    expect((await submit(ID('b'), { campos: { celular: '(45) 99911-2233' } })).status).toBe(409)
  })

  it('a API chega primeiro sem origem; o navegador completa a origem sem duplicar', async () => {
    const proof = await consent()
    await submit(ID('c'))
    expect((await saved(ID('c')))?.atribuicao.estado).toBe('ausente')
    await capture(ID('c'), { atribuicao: { comprovante: proof.comprovante, visitas: [visit('visita-03', 'verao', 1)] } })
    expect((await saved(ID('c')))?.atribuicao.estado).toBe('feita')
    expect(await counts()).toEqual({ leads: 1, contatos: 1 })
    expect(await MarketingInteraction.countDocuments({ companyId })).toBe(1)
  })

  it('oportunidade aberta é reaproveitada, com a interação posterior', async () => {
    await submit(ID('d'))
    const proof = await consent()
    await capture(ID('e'), { atribuicao: { comprovante: proof.comprovante, visitas: [visit('visita-04', 'verao', 1)] } })
    expect(await counts()).toEqual({ leads: 1, contatos: 1 })
    expect(await saved(ID('e'))).toMatchObject({ estado: 'concluida', criado: false })
    expect((await MarketingInteraction.findOne({ companyId }).lean())?.natureza).toBe('posterior')
  })

  it('queda depois de criar a oportunidade: a retomada volta a ela, mesmo encerrada', async () => {
    const update = MarketingSubmission.findOneAndUpdate.bind(MarketingSubmission)
    const spy = vi.spyOn(MarketingSubmission, 'findOneAndUpdate')
      .mockImplementationOnce(((...args: Parameters<typeof update>) => update(...args)) as never)
      .mockImplementationOnce((() => ({ lean: () => Promise.reject(new Error('queda')) })) as never)
    expect((await submit(ID('f'))).status).toBe(202)
    spy.mockRestore()
    expect((await saved(ID('f')))?.estado).toBe('processando')
    const lead = await Lead.findOne({ companyId }).lean()
    await Lead.collection.updateOne({ _id: lead!._id }, { $set: { etapa: 'perdido', emAndamento: false } })
    expect(await recoverSubmissions(await getRetentionPolicy(), new Date(Date.now() + 10 * 60_000))).toEqual({ retomados: 1, descartados: 0 })
    expect(await counts()).toEqual({ leads: 1, contatos: 1 })
    expect(await saved(ID('f'))).toMatchObject({ estado: 'concluida', leadId: lead!._id, criado: true })
  })

  it('Marketing desligado ou sem autorização: o envio comercial entra e a origem não é guardada', async () => {
    mocks.collection = false
    expect((await consent()).comprovante).toBeNull()
    await submit(ID('g'), { consentimento: { atribuicao: true, textos: { atribuicao: 1 }, referencia: 'cmp-1', manifestadaEm: new Date(Date.now() - 1000).toISOString() }, visitas: [visit('visita-05', 'verao')] })
    expect(await counts()).toEqual({ leads: 1, contatos: 1 })
    expect((await saved(ID('g')))?.atribuicao).toMatchObject({ estado: 'ausente', dados: null })
    expect([await MarketingConsent.countDocuments({}), await MarketingInteraction.countDocuments({})]).toEqual([0, 0])
  })

  it('comprovante alterado ou visita anterior à autorização não viram origem', async () => {
    const proof = await consent()
    await capture(ID('h'), { atribuicao: { comprovante: `${proof.comprovante.slice(0, -4)}AAAA`, visitas: [visit('visita-06', 'verao')] } })
    await capture(ID('i'), { atribuicao: { comprovante: proof.comprovante, visitas: [visit('visita-07', 'verao', -DAY)] } })
    expect(await MarketingInteraction.countDocuments({ companyId })).toBe(0)
  })

  it('recusa feita à empresa prevalece sobre o sinal do site', async () => {
    const contactId = await seedContact()
    await MarketingConsent.create({ companyId, contactId, finalidade: 'atribuicao', estado: 'recusada', fonte: 'whatsapp', textoVersao: 1, evidenciaRef: 'conversa', manifestadaEm: new Date(Date.now() - DAY), registradaEm: new Date(), registradaPor: 'a', politicaVersao: 0, validaAte: null })
    const proof = await consent()
    await capture(ID('j'), { atribuicao: { comprovante: proof.comprovante, visitas: [visit('visita-08', 'verao', 1)] } })
    expect(await counts()).toEqual({ leads: 1, contatos: 1 })
    expect(await MarketingInteraction.countDocuments({ companyId })).toBe(0)
    expect(await MarketingConsent.countDocuments({ companyId, contactId, estado: 'autorizada' })).toBe(0)
  })

  it('revogar pelo comprovante bloqueia o que já foi guardado e o que vier com ele', async () => {
    const proof = await consent()
    const atribuicao = { comprovante: proof.comprovante, visitas: [visit('visita-09', 'verao', 1)] }
    await capture(ID('k'), { atribuicao })
    expect((await Lead.findOne({ companyId }).lean())?.origemMarketing?.ultima).toBeTruthy()
    expect((await call(postRevoke, { comprovante: proof.comprovante })).status).toBe(202)
    expect((await call(postRevoke, { comprovante: proof.comprovante })).status).toBe(202)
    expect((await Lead.findOne({ companyId }).lean())?.origemMarketing?.ultima ?? null).toBeNull()
    await capture(ID('l'), { atribuicao: { ...atribuicao, visitas: [visit('visita-10', 'outono', 1)] } })
    expect(await MarketingInteraction.countDocuments({ companyId, bloqueadaEm: null })).toBe(0)
    // Pelo envio, só com a credencial privada.
    expect((await call(postRevoke, { submissaoId: ID('k') })).status).toBe(401)
    expect((await call(postRevoke, { submissaoId: ID('k') }, { authorization: `Bearer ${CREDENTIAL}` })).status).toBe(202)
  })

  it('retirar só o compartilhamento na ficha chega ao /config e aos próximos envios; a origem continua', async () => {
    await MarketingSettings.updateOne({ companyId }, { $push: { textos: { versao: 2, finalidade: 'compartilhamento', texto: 'Compartilha?', criadoEm: new Date(), criadoPor: 'a' } } })
    const proof = await consent({ compartilhamento: true, textos: { atribuicao: 1, compartilhamento: 2 } })
    const other = await consent({ compartilhamento: true, textos: { atribuicao: 1, compartilhamento: 2 } })
    const config = async (manifestacao: string) => {
      const response = await (getConfig as unknown as Handler)(new NextRequest(`https://crm.test/api/entrada?manifestacao=${manifestacao}`, { headers: { origin: ORIGIN } }), { params: Promise.resolve({ slug: 'acme', siteId: 'site-publico' } as never) })
      return (await response.json()).data
    }
    await capture(ID('p'), { atribuicao: { comprovante: proof.comprovante, visitas: [visit('visita-p1', 'verao', 1)] } })
    expect(await config(proof.manifestacaoId)).toMatchObject({ manifestacaoRevogada: false, compartilhamentoRevogado: false })
    const contact = await Contact.findOne({ companyId }).lean()
    const crossed = await consent({ compartilhamento: true, textos: { atribuicao: 1, compartilhamento: 2 } })
    const original = (await saved(ID('p')))!
    const authorization = (await MarketingConsent.findOne({ companyId, submissaoId: original._id, finalidade: 'atribuicao' }).lean())!
    const { _id: originalId, ...scopedConsent } = authorization
    expect(originalId).toBeTruthy()
    await MarketingConsent.create({ ...scopedConsent, submissaoId: null, referenciaId: new Types.ObjectId(), manifestacoes: [proof.manifestacaoId, crossed.manifestacaoId] })
    await revokeConsent(ctx(), String(contact!._id), 'compartilhamento')
    expect(await config(proof.manifestacaoId)).toMatchObject({ manifestacaoRevogada: false, compartilhamentoRevogado: true })
    expect(await config(crossed.manifestacaoId)).toMatchObject({ manifestacaoRevogada: false, compartilhamentoRevogado: true })
    expect(await config(other.manifestacaoId)).toMatchObject({ compartilhamentoRevogado: false })
    // O mesmo comprovante com outro telefone: só a origem é autorizada.
    await capture(ID('q'), { campos: { nome: 'João', celular: '(45) 99911-2233' }, atribuicao: { comprovante: proof.comprovante, visitas: [visit('visita-q1', 'outono', 1)] } })
    const { _id } = (await saved(ID('q')))!
    expect(await MarketingConsent.distinct('finalidade', { companyId, submissaoId: _id, estado: 'autorizada' })).toEqual(['atribuicao'])
    expect(await MarketingInteraction.countDocuments({ companyId, bloqueadaEm: null })).toBe(2)
  })

  it('eliminar os dados do contato impede que o navegador traga a origem de volta', async () => {
    const proof = await consent()
    await capture(ID('m'), { atribuicao: { comprovante: proof.comprovante, visitas: [visit('visita-11', 'verao', 1)] } })
    const contact = await Contact.findOne({ companyId }).lean()
    await eraseContactMarketing(ctx(), String(contact!._id))
    await capture(ID('n'), { atribuicao: { comprovante: proof.comprovante, visitas: [visit('visita-11', 'verao', 1)] } })
    expect([await MarketingInteraction.countDocuments({ companyId }), await MarketingEvidence.countDocuments({ companyId })]).toEqual([0, 0])
    expect(await counts()).toEqual({ leads: 1, contatos: 1 })
  })

  it.each([
    ['só e-mail', { nome: 'Maria', email: 'maria@exemplo.com.br' }, 'sem_celular'],
    ['só telefone fixo', { telefone: '(45) 3225-1234' }, 'telefone_fixo'],
  ])('%s fica pendente, com a mesma resposta e sem criar nada', async (_, campos, pendencia) => {
    const response = await submit(ID('o'), { campos })
    expect([response.status, response.body]).toEqual([202, { success: true, data: { recebido: true } }])
    expect(await saved(ID('o'))).toMatchObject({ estado: 'pendente', pendencia })
    expect(await counts()).toEqual({ leads: 0, contatos: 0 })
    expect((await getSite(ctx(), String(siteId))).situacao).toBe('atencao')
  })

  it('número em dois cadastros: ninguém é escolhido até a pessoa decidir, e só entre os do número', async () => {
    const clients = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()]
    await Client.collection.insertMany(clients.map((_id) => ({ _id, companyId, razaoSocial: `Cliente ${String(_id)}` })) as never)
    const [chosen, , other] = [await seedContact({ clientId: clients[0] }), await seedContact({ clientId: clients[1] }), await seedContact({ clientId: clients[2], celular: '5545999112233' })]
    await submit(ID('p'))
    const pending = await saved(ID('p'))
    expect(pending).toMatchObject({ estado: 'pendente', pendencia: 'numero_em_varios_cadastros' })
    await expect(resolvePending(ctx(), String(pending!._id), { acao: 'escolher_contato', contactId: String(other) })).rejects.toMatchObject({ code: 'CONTACT_MISMATCH' })
    expect(await resolvePending(ctx(), String(pending!._id), { acao: 'escolher_contato', contactId: String(chosen) })).toMatchObject({ situacao: 'resolvida' })
    expect(String((await Lead.findOne({ companyId }).lean())?.clientId)).toBe(String(clients[0]))
    expect(String((await saved(ID('p')))?.contactId)).toBe(String(chosen))
    await expect(resolvePending(ctx(), String(pending!._id), { acao: 'descartar' })).rejects.toBeTruthy()
  })

  it('contato descadastrado: resposta igual, sem oportunidade e sem guardar os dados', async () => {
    await seedContact({ optOutEm: new Date() })
    expect((await submit(ID('q'))).body).toEqual({ success: true, data: { recebido: true } })
    expect(await saved(ID('q'))).toMatchObject({ estado: 'bloqueada', dados: null })
    expect((await counts()).leads).toBe(0)
  })

  it('cliente existente: a filial e o vendedor vêm dele, não do formulário', async () => {
    const [clientId, filialId, vendedorId] = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()]
    await Client.collection.insertOne({ _id: clientId, companyId, razaoSocial: 'Acme', filialId, vendedorId } as never)
    await seedContact({ clientId })
    await submit(ID('r'))
    const lead = await Lead.findOne({ companyId }).lean()
    expect([String(lead?.clientId), String(lead?.filialId), String(lead?.responsavelId)]).toEqual([String(clientId), String(filialId), String(vendedorId)])
  })

  it('a pendência vencida perde os dados, mas o identificador continua impedindo a repetição', async () => {
    await submit(ID('s'), { campos: { email: 'maria@exemplo.com.br' } })
    expect(await recoverSubmissions(await getRetentionPolicy(), new Date(Date.now() + 31 * DAY))).toEqual({ retomados: 0, descartados: 1 })
    expect(await saved(ID('s'))).toMatchObject({ estado: 'descartada', dados: null })
    expect((await submit(ID('s'), { campos: { email: 'maria@exemplo.com.br' } })).status).toBe(202)
    expect(await MarketingSubmission.countDocuments({ companyId })).toBe(1)
  })

  it('empresa, site e formulário desconhecidos respondem 404; origem, sessão e credencial erradas são recusadas', async () => {
    expect((await call(getConfig, undefined, undefined, { slug: 'outra' })).status).toBe(404)
    expect((await call(getConfig, undefined, undefined, { siteId: 'nao-existe' })).status).toBe(404)
    const foreign = await call(getConfig, undefined, { origin: 'https://acme.com.br' })
    expect([foreign.status, foreign.headers.get('access-control-allow-origin')]).toEqual([403, null])
    const allowed = await call(getConfig)
    expect(allowed.headers.get('access-control-allow-origin')).toBe(ORIGIN)
    expect(JSON.stringify(allowed.body)).not.toContain('zms_')
    expect((await capture(ID('t'), { sessao: `${'x'.repeat(30)}.abc` })).status).toBe(401)
    expect((await call(postSubmission, { submissaoId: ID('t'), campos: FIELDS }, { authorization: 'Bearer zms_errada' })).status).toBe(401)
    expect((await submit(ID('t'), { filialId: String(new Types.ObjectId()) })).status).toBe(400)
    await MarketingSite.updateOne({ _id: siteId }, { $set: { ativo: false } })
    expect((await submit(ID('t'))).status).toBe(409)
    expect(await counts()).toEqual({ leads: 0, contatos: 0 })
  })

  it('excesso de envios do mesmo visitante: 429 com Retry-After', async () => {
    const sessao = await session()
    let last = { status: 0, headers: new Headers() } as Awaited<ReturnType<typeof call>>
    for (let index = 0; index < 11; index++) last = await call(postCapture, { sessao, submissaoId: ID('u'), campos: FIELDS })
    expect([last.status, last.headers.get('retry-after')]).toEqual([429, '60'])
  })

  describe('credencial privada', () => {
    const CRM = 'https://crm.test'
    const headers = (session = 'sessao-1') => ({ origin: CRM, 'content-type': 'application/json', cookie: `authjs.session-token=${session}` })
    const route = (handler: unknown, body: unknown, session?: string) => call(handler, body, headers(session), { siteId: String(siteId) })
    const works = async (credential: string, letter: string) => (await call(postSubmission, { submissaoId: ID(letter), campos: FIELDS }, { authorization: `Bearer ${credential}` })).status
    beforeEach(() => {
      vi.stubEnv('NEXT_PUBLIC_APP_URL', CRM)
      mocks.ctx = ctx()
    })

    it('troca só com a prova da mesma operação e sessão, uma vez; recusada, a anterior continua valendo', async () => {
      // A mesma pessoa em todas as chamadas: o que muda é a sessão.
      const { confirmacao } = (await route(confirmCredentialRoute, { operacao: 'trocar' })).body.data
      expect((await route(issueCredentialRoute, { operacao: 'trocar', confirmacao: 'x'.repeat(43) })).status).toBe(403)
      expect((await route(issueCredentialRoute, { operacao: 'trocar', confirmacao }, 'sessao-2')).status).toBe(403)
      expect((await route(revokeCredentialRoute, { confirmacao })).status).toBe(403)
      expect(await works(CREDENTIAL, 'A')).toBe(202)
      const attempts = await Promise.all([route(issueCredentialRoute, { operacao: 'trocar', confirmacao }), route(issueCredentialRoute, { operacao: 'trocar', confirmacao })])
      expect(attempts.map((item) => item.status).sort()).toEqual([201, 403])
      const issued = attempts.find((item) => item.status === 201)!.body.data.credencial
      expect([await works(CREDENTIAL, 'B'), await works(issued, 'B')]).toEqual([401, 202])
    })

    it('prova que vence entre o início da troca e a escrita é recusada, e a anterior continua valendo', async () => {
      const { confirmacao } = (await route(confirmCredentialRoute, { operacao: 'trocar' })).body.data
      mocks.onPlan = async () => {
        await MarketingSite.updateOne({ _id: siteId }, { $set: { 'confirmacaoCredencial.expiraEm': new Date(Date.now() + 40) } })
        await new Promise((resolve) => setTimeout(resolve, 80))
      }
      expect((await route(issueCredentialRoute, { operacao: 'trocar', confirmacao })).status).toBe(403)
      expect(await works(CREDENTIAL, 'O')).toBe(202)
    })

    it('prova alterada é recusada mesmo com o número certo', async () => {
      const { confirmacao } = (await route(confirmCredentialRoute, { operacao: 'trocar' })).body.data as { confirmacao: string }
      const [body, signature] = confirmacao.split('.')
      const payload = JSON.parse(Buffer.from(body!, 'base64url').toString())
      const forged = Buffer.from(JSON.stringify({ ...payload, e: payload.e + 60_000 })).toString('base64url')
      expect((await route(issueCredentialRoute, { operacao: 'trocar', confirmacao: `${forged}.${signature}` })).status).toBe(403)
      expect((await route(issueCredentialRoute, { operacao: 'trocar', confirmacao })).status).toBe(201)
    })

    it('confirmação vencida é recusada; revogar exige a própria', async () => {
      const expired = (await route(confirmCredentialRoute, { operacao: 'revogar' })).body.data.confirmacao
      await MarketingSite.updateOne({ _id: siteId }, { $set: { 'confirmacaoCredencial.expiraEm': new Date(Date.now() - 1) } })
      expect((await route(revokeCredentialRoute, { confirmacao: expired })).status).toBe(403)
      expect(await works(CREDENTIAL, 'C')).toBe(202)
      const { confirmacao } = (await route(confirmCredentialRoute, { operacao: 'revogar' })).body.data
      expect((await route(revokeCredentialRoute, { confirmacao })).status).toBe(200)
      expect(await works(CREDENTIAL, 'D')).toBe(401)
    })
  })

  it('contato entregue sem origem e completado depois: uma oportunidade, com a campanha', async () => {
    const proof = await consent()
    const { complemento } = (await capture(ID('Q'))).body.data as { complemento: string }
    const atribuicao = { comprovante: proof.comprovante, visitas: [visit('visita-18', 'verao', 1)] }
    await capture(ID('R'))
    // O recibo só vale para o próprio envio, sem alteração e no lugar dos campos.
    expect((await capture(ID('R'), { campos: undefined, complemento, atribuicao })).status).toBe(422)
    expect((await capture(ID('Q'), { campos: undefined, complemento: `${complemento}x`, atribuicao })).status).toBe(422)
    expect((await capture(ID('Q'), { complemento, atribuicao })).status).toBe(400)
    expect(await MarketingInteraction.countDocuments({ companyId })).toBe(0)
    expect((await capture(ID('Q'), { campos: undefined, complemento, atribuicao })).status).toBe(202)
    expect(await counts()).toEqual({ leads: 1, contatos: 1 })
    expect((await MarketingInteraction.findOne({ companyId }).lean())?.campanha?.nome).toBe('verao')
  })

  it('comprovante já revogado: o envio pendente é recebido e não guarda nada publicitário, nem ao repetir', async () => {
    const proof = await consent()
    const atribuicao = { comprovante: proof.comprovante, visitas: [visit('visita-12', 'verao', 1)] }
    const campos = { nome: 'Maria', email: 'maria@exemplo.com.br' }
    await call(postRevoke, { comprovante: proof.comprovante })
    for (let index = 0; index < 2; index++) expect((await capture(ID('E'), { campos, atribuicao })).status).toBe(202)
    expect(await saved(ID('E'))).toMatchObject({ estado: 'pendente', atribuicao: { estado: 'ausente', dados: null, manifestacaoId: null } })
  })

  it('revogação simultânea ao envio nunca deixa a origem na fila', async () => {
    for (const letter of ['F', 'G', 'H', 'I']) {
      const proof = await consent()
      const atribuicao = { comprovante: proof.comprovante, visitas: [visit(`visita-1${letter}`, 'verao', 1)] }
      const statuses = await Promise.all([capture(ID(letter), { campos: { email: 'maria@exemplo.com.br' }, atribuicao }), call(postRevoke, { comprovante: proof.comprovante })])
      expect(statuses.map((item) => item.status)).toEqual([202, 202])
      expect((await saved(ID(letter)))?.atribuicao.dados ?? null).toBeNull()
    }
  })

  it('cookies da Meta só são guardados com o compartilhamento em vigor, também pela API', async () => {
    const signals = { cliques: { gclid: 'g-1', fbc: 'fb.1.c', fbp: 'fb.1.p' } }
    const pending = { email: 'maria@exemplo.com.br' }
    const stored = async (letter: string) => decryptSecret((await saved(ID(letter)))!.atribuicao.dados as never)
    const consentimento = (compartilhamento: boolean) => ({ atribuicao: true, compartilhamento, textos: { atribuicao: 1, ...(compartilhamento ? { compartilhamento: 2 } : {}) }, referencia: `cmp-${compartilhamento}`, manifestadaEm: new Date(Date.now() - 1000).toISOString() })
    await MarketingSettings.updateOne({ companyId }, { $push: { textos: { versao: 2, finalidade: 'compartilhamento', texto: 'Compartilha?', criadoEm: new Date(), criadoPor: 'a' } } })
    await submit(ID('J'), { campos: pending, consentimento: consentimento(false), visitas: [visit('visita-13', 'verao', 0, signals)] })
    expect(await stored('J')).toContain('g-1')
    expect(await stored('J')).not.toContain('fb.1')
    await submit(ID('K'), { campos: pending, consentimento: consentimento(true), visitas: [visit('visita-14', 'verao', 0, signals)] })
    expect(await stored('K')).toContain('fb.1.c')
    // A empresa usa só a atribuição: o comprovante diz isso, e o pedido do site não vale.
    await MarketingSettings.updateOne({ companyId }, { $set: { finalidades: ['atribuicao'] } })
    const proof = (await call(postConsent, { sessao: await session(), atribuicao: true, compartilhamento: true, textos: { atribuicao: 1, compartilhamento: 2 }, referencia: 'cmp' })).body.data
    expect(proof.finalidades).toEqual({ atribuicao: true, compartilhamento: false })
    await capture(ID('L'), { campos: pending, atribuicao: { comprovante: proof.comprovante, visitas: [visit('visita-15', 'verao', 1, signals)] } })
    expect(await stored('L')).not.toContain('fb.1')
  })

  it('site dividido entre filiais: envio e problema da outra filial não mudam nada para quem só alcança a sua', async () => {
    const [mine, other] = [new Types.ObjectId(), new Types.ObjectId()]
    await MarketingForm.updateOne({ companyId, identificador: 'contato' }, { $set: { filialId: mine } })
    const now = new Date()
    await MarketingForm.create({ companyId, siteId, identificador: 'outra', nome: 'Outra', confirmacao: 'evento', mapeamento: { nome: 'nome', celular: 'fone' }, etapa: 'lead', filialId: other, ativo: true, versao: 1, createdBy: 'a', updatedBy: 'a', createdAt: now, updatedAt: now })
    const branchCtx = { ...ctx(), scopedFilter: async () => ({ companyId, filialId: { $in: [mine] } }) } as unknown as CompanyContext
    const sessao = await session()
    await MarketingSite.updateOne({ _id: siteId }, { $set: { ultimaComunicacaoEm: new Date(Date.now() - 60_000) } })
    const before = await getSite(branchCtx, String(siteId))
    await call(postSubmission, { submissaoId: ID('M'), campos: { email: 'maria@exemplo.com.br' } }, { authorization: `Bearer ${CREDENTIAL}` }, { formId: 'outra' })
    await call(postDiagnostic, { sessao, problemas: ['campo_nao_encontrado'], formulario: 'outra' })
    // O envio pelo navegador com a sessão vencida renova a configuração.
    await MarketingSite.updateOne({ _id: siteId }, { $set: { ultimaComunicacaoEm: new Date(Date.now() - 3 * 3_600_000) } })
    before.ultimaComunicacaoEm = (await getSite(branchCtx, String(siteId))).ultimaComunicacaoEm
    const renewed = await configWith('?renovacao=1')
    expect((await call(postCapture, { sessao: renewed, submissaoId: ID('P'), campos: { email: 'maria@exemplo.com.br' } }, { origin: ORIGIN }, { formId: 'outra' })).status).toBe(202)
    expect(await saved(ID('M'))).toBeTruthy()
    expect(await getSite(branchCtx, String(siteId))).toEqual(before)
    const all = await getSite(ctx(), String(siteId))
    expect(all.formularios.find((item) => item.identificador === 'outra')).toMatchObject({ pendencias: 2, ultimaSubmissaoEm: expect.any(String) })
  })

  describe('travessia entre endereços do site', () => {
    const OTHER = 'https://contato.acme.com.br'
    const CODE = 'c'.repeat(48)
    const send = async (comprovante: string, extra: object = {}) => call(postTransfer, { sessao: await session(), codigo: CODE, destino: OTHER, expiraEm: new Date(Date.now() + 10 * DAY).toISOString(), atribuicao: { comprovante, visitas: [visit('visita-16', 'verao', 1)] }, ...extra })
    const otherSession = async () => (await call(getConfig, undefined, { origin: OTHER })).body.data.sessao
    const redeemWith = async (comprovante: string, extra: object = {}) => (await call(postRedeem, { sessao: await otherSession(), codigo: CODE, comprovante, ...extra }, { origin: OTHER })).body.data
    /** Escolha feita no endereço de destino. */
    const consentThere = async (extra: object = {}) => (await call(postConsent, { sessao: await otherSession(), atribuicao: true, textos: { atribuicao: 1 }, referencia: 'cmp-2', ...extra }, { origin: OTHER })).body.data as { comprovante: string }
    const redeem = async () => (await redeemWith((await consentThere()).comprovante)).origem
    beforeEach(() => MarketingSite.updateOne({ _id: siteId }, { $set: { origens: [ORIGIN, OTHER] } }))

    it('a origem chega ao outro endereço uma vez, e o envio de lá traz a campanha', async () => {
      const proof = await consent()
      expect((await send(proof.comprovante)).status).toBe(202)
      expect(JSON.stringify(await MarketingTransfer.find().lean())).not.toMatch(/clique-|cccccc/)
      // O próprio endereço de saída não resgata.
      expect((await call(postRedeem, { sessao: await session(), codigo: CODE, comprovante: proof.comprovante })).body.data.origem).toBeNull()
      const origem = await redeem()
      expect(Date.parse(origem.expiraEm)).toBeLessThanOrEqual(Date.now() + 10 * DAY)
      expect(await redeem()).toBeNull()
      const sent = await call(postCapture, { sessao: await otherSession(), submissaoId: ID('N'), campos: FIELDS, atribuicao: { comprovante: origem.comprovante, visitas: origem.visitas } }, { origin: OTHER })
      expect(sent.status).toBe(202)
      expect((await MarketingInteraction.findOne({ companyId }).lean())?.campanha?.nome).toBe('verao')
    })

    it('só a saída autorizou o compartilhamento: a resposta não traz nenhum dado da origem', async () => {
      await MarketingSettings.updateOne({ companyId }, { $push: { textos: { versao: 2, finalidade: 'compartilhamento', texto: 'Compartilha?', criadoEm: new Date(), criadoPor: 'a' } } })
      const both = { compartilhamento: true, textos: { atribuicao: 1, compartilhamento: 2 } }
      const source = await consent(both)
      await send(source.comprovante, { atribuicao: { comprovante: source.comprovante, visitas: [visit('visita-17', 'verao', 1, { cliques: { fbc: 'fb.1.c', fbp: 'fb.1.p' } })] } })
      expect(await redeemWith((await consentThere()).comprovante)).toEqual({ origem: null, encerrada: true })
      expect(await redeemWith('comprovante-inventado')).toEqual({ origem: null, encerrada: true })
      // A escolha feita na saída não vale como escolha do destino.
      expect(await redeemWith(source.comprovante)).toEqual({ origem: null, encerrada: true })
      const revoked = await consentThere(both)
      await call(postRevoke, { comprovante: revoked.comprovante })
      expect(await redeemWith(revoked.comprovante)).toEqual({ origem: null, encerrada: true })
      expect(JSON.stringify(await redeemWith((await consentThere(both)).comprovante))).toContain('fb.1.c')
    })

    it('código que ainda não chegou pode ser pedido de novo', async () => {
      const [proof, there] = [await consent(), await consentThere()]
      expect(await redeemWith(there.comprovante)).toEqual({ origem: null, encerrada: false })
      await send(proof.comprovante)
      expect((await redeemWith(there.comprovante)).origem.visitas).toHaveLength(1)
    })

    it('a mesma autorização repete o resgate até confirmar; outra não recebe nada', async () => {
      const [proof, there, stranger] = [await consent(), await consentThere(), await consentThere()]
      await send(proof.comprovante)
      const both = await Promise.all([redeemWith(there.comprovante), redeemWith(there.comprovante)])
      expect(both.map((item) => item.origem?.visitas.length)).toEqual([1, 1])
      expect(await redeemWith(stranger.comprovante)).toEqual({ origem: null, encerrada: true })
      await redeemWith(stranger.comprovante, { aplicada: true })
      expect((await redeemWith(there.comprovante)).origem.visitas).toHaveLength(1)
      await redeemWith(there.comprovante, { aplicada: true })
      expect(await MarketingTransfer.countDocuments()).toBe(0)
      expect((await redeemWith(there.comprovante)).origem).toBeNull()
    })

    it('revogar no destino apaga a origem já reservada a ele', async () => {
      const [proof, there] = [await consent(), await consentThere()]
      await send(proof.comprovante)
      await redeemWith(there.comprovante)
      await call(postRevoke, { comprovante: there.comprovante }, { origin: OTHER })
      expect(await MarketingTransfer.countDocuments()).toBe(0)
    })

    it.each(['destino', 'saída'])('revogação na %s concluída entre a conferência e a reserva: nada é devolvido nem reservado', async (side) => {
      const [proof, there] = [await consent(), await consentThere()]
      await send(proof.comprovante)
      const findOne = MarketingTransfer.findOne.bind(MarketingTransfer)
      const spy = vi.spyOn(MarketingTransfer, 'findOne').mockImplementationOnce(((filter: object) => ({
        lean: async () => {
          const transfer = await findOne(filter).lean()
          const [comprovante, origin] = side === 'destino' ? [there.comprovante, OTHER] : [proof.comprovante, ORIGIN]
          expect((await call(postRevoke, { comprovante }, { origin })).status).toBe(202)
          return transfer
        },
      })) as never)
      try {
        expect(await redeemWith(there.comprovante)).toEqual({ origem: null, encerrada: true })
      } finally {
        spy.mockRestore()
      }
      expect(await MarketingTransfer.countDocuments({ resgatadoPor: { $ne: null } })).toBe(0)
      expect(await MarketingTransfer.countDocuments()).toBe(side === 'destino' ? 1 : 0)
    })

    it.each(['destino', 'saída'])('revogação (%s) concluída depois de a reserva ser confirmada: a resposta não traz a origem', async (side) => {
      const [proof, there] = [await consent(), await consentThere()]
      await send(proof.comprovante)
      const reached = vi.fn()
      mocks.afterCommit = async () => {
        reached(await MarketingTransfer.countDocuments({ resgatadoPor: { $ne: null } }))
        const [comprovante, origin] = side === 'destino' ? [there.comprovante, OTHER] : [proof.comprovante, ORIGIN]
        expect((await call(postRevoke, { comprovante }, { origin })).status).toBe(202)
      }
      expect(await redeemWith(there.comprovante)).toEqual({ origem: null, encerrada: true })
      expect(reached.mock.calls).toEqual([[1]])
      expect(await MarketingTransfer.countDocuments()).toBe(0)
    })

    it('revogação simultânea ao resgate nunca deixa uma reserva gravada', async () => {
      for (let round = 0; round < 6; round++) {
        await MarketingTransfer.deleteMany({})
        // As voltas somadas passariam do limite de chamadas por minuto.
        await MarketingRateBucket.deleteMany({})
        const [proof, there] = [await consent(), await consentThere()]
        await send(proof.comprovante)
        const [, revoked] = await Promise.all([redeemWith(there.comprovante), call(postRevoke, { comprovante: there.comprovante }, { origin: OTHER })])
        expect(revoked.status).toBe(202)
        expect(await MarketingTransfer.countDocuments({ resgatadoPor: { $ne: null } })).toBe(0)
        expect((await redeemWith(there.comprovante)).origem).toBeNull()
      }
    })

    it('destino fora do cadastro é recusado; comprovante revogado ou código vencido não entrega nada', async () => {
      const proof = await consent()
      expect((await send(proof.comprovante, { destino: 'https://outro.com.br' })).status).toBe(422)
      await send(proof.comprovante)
      await MarketingTransfer.updateMany({}, { $set: { expiraEm: new Date(Date.now() - 1) } })
      expect(await redeem()).toBeNull()
      await MarketingTransfer.deleteMany({})
      await send(proof.comprovante)
      await call(postRevoke, { comprovante: proof.comprovante })
      expect(await MarketingTransfer.countDocuments()).toBe(0)
      await send(proof.comprovante)
      expect(await redeem()).toBeNull()
    })
  })

  describe('sinais da Meta Ads (ZC-99)', () => {
    const FULL = { ...FIELDS, email: ' Maria@Acme.com ' }
    const share = async () => {
      await MarketingSettings.updateOne({ companyId }, { $set: { finalidades: ['atribuicao', 'compartilhamento'], textos: ['atribuicao', 'compartilhamento'].map((finalidade) => ({ finalidade, versao: 1, texto: 'x', criadoEm: new Date(Date.now() - DAY), criadoPor: 'a' })) } })
      return consent({ compartilhamento: true, textos: { atribuicao: 1, compartilhamento: 1 } })
    }
    const signals = (extra: object = {}) => ({ em: new Date().toISOString(), pagina: `${ORIGIN}/contato`, navegador: 'Navegador', ...extra })
    const evidence = async () => {
      const row = await MarketingWebConversionEvidence.findOne({ companyId }).lean()
      return row && (JSON.parse(decryptSecret(row.dados)) as StoredSignals)
    }

    it('o e-mail do formulário vira o hash enviado à Meta, sem ficar no envio', async () => {
      const { comprovante } = await share()
      await capture(ID('m'), { campos: FULL, atribuicao: { comprovante, visitas: [], sinais: signals() } })
      const stored = await evidence()
      expect(matchData({ email: stored!.email, celular: null }, stored)).toMatchObject({ em: [createHash('sha256').update('maria@acme.com').digest('hex')] })
      expect(await saved(ID('m'))).toMatchObject({ estado: 'concluida', dados: null })
    })

    it('sem o compartilhamento, o e-mail não é guardado para a Meta', async () => {
      await share()
      const { comprovante } = await consent()
      await capture(ID('n'), { campos: FULL, atribuicao: { comprovante, visitas: [], sinais: signals() } })
      expect(await evidence()).toBeNull()
    })

    it('o horário do aceite que chega no complemento corrige o do recebimento', async () => {
      const { comprovante } = await share()
      const em = new Date().toISOString()
      await new Promise((resolve) => setTimeout(resolve, 20))
      const first = await capture(ID('p'), { campos: FULL })
      expect((await saved(ID('p')))!.ocorridaEm).toBeNull()
      await call(postCapture, { sessao: await session(), submissaoId: ID('p'), complemento: first.body.data.complemento, atribuicao: { comprovante, visitas: [], sinais: signals({ em }) } })
      expect((await saved(ID('p')))!.ocorridaEm).toEqual(new Date(em))
    })
  })
})
