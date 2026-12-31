import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'
import { NextRequest } from 'next/server'

/**
 * Referência do WhatsApp (ZC-97) contra um MongoDB REAL: emissão pela rota pública e associação pela mensagem. A
 * unicidade, o uso único e a revogação dependem do banco. Só roda com `MONGODB_TEST_URI` (replica set).
 */
const URI = process.env.MONGODB_TEST_URI
const ORIGIN = 'https://www.acme.com.br'
const NUMBER = new Types.ObjectId()

const mocks = vi.hoisted(() => ({ companyId: '', destino: {} as Record<string, unknown> }))
vi.mock('@/lib/auth/server', async (original) => ({ ...(await original<object>()), findActiveCompanyBySlug: async (slug: string) => (slug === 'acme' ? { id: mocks.companyId, slug } : null) }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: vi.fn(), publishToChannels: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({ ...(await original<object>()), marketingPlanAvailability: async () => ({ available: true, reason: null }), isCollectionEnabled: async () => true }))
vi.mock('@/features/whatsapp/numbers/directory', async (original) => ({ ...(await original<object>()), findSendingNumber: async (_company: string, id: string) => ({ canal: 'meta', id, companyId: mocks.companyId, ativo: true, removido: false, titulo: 'Vendas', number: { phoneNumberId: 'PN1', displayPhoneNumber: '+55 45 99988-7766' }, ...mocks.destino }) }))

import { Contact } from '@/lib/db/models/Contact'
import { Conversation } from '@/lib/db/models/Conversation'
import { Lead } from '@/lib/db/models/Lead'
import { MarketingConsent } from '@/lib/db/models/MarketingConsent'
import { MarketingInteraction } from '@/lib/db/models/MarketingInteraction'
import { MarketingSettings } from '@/lib/db/models/MarketingSettings'
import { MarketingSite } from '@/lib/db/models/MarketingSite'
import { MarketingSubmission } from '@/lib/db/models/MarketingSubmission'
import { MarketingWebManifestation } from '@/lib/db/models/MarketingWebManifestation'
import { MarketingWhatsAppButton } from '@/lib/db/models/MarketingWhatsAppButton'
import { MarketingWhatsAppReference } from '@/lib/db/models/MarketingWhatsAppReference'
import { Message } from '@/lib/db/models/Message'
import { marketingOriginMigration } from '@/lib/db/migrations/marketing-origin'
import { marketingSitesMigration } from '@/lib/db/migrations/marketing-sites'
import { marketingWhatsAppReferencesMigration, whatsappReferenceIndexPlan } from '@/lib/db/migrations/marketing-whatsapp-references'
import { settleOrigin } from '@/features/marketing/services/recovery-service'
import { redeemReference, referenceCandidate } from '@/features/marketing/sites/services/whatsapp-reference-redemption'
import { GET as getConfig } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/config/route'
import { POST as postConsent } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/consentimento/route'
import { POST as postRevoke } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/consentimento/revogar/route'
import { POST as postReference } from '@/app/api/entrada/v1/[slug]/marketing/sites/[siteId]/whatsapp/referencias/route'

const companyId = new Types.ObjectId()
const siteId = new Types.ObjectId()

type Handler = (req: NextRequest, context: { params: Promise<never> }) => Promise<Response>
async function call(handler: unknown, body?: unknown, slug = 'acme') {
  const req = new NextRequest('https://crm.test/api/entrada', { method: body === undefined ? 'GET' : 'POST', headers: { origin: ORIGIN }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const response = await (handler as Handler)(req, { params: Promise.resolve({ slug, siteId: 'site-publico' } as never) })
  return { status: response.status, body: await response.json() }
}
const session = async () => (await call(getConfig)).body.data.sessao as string
const consent = async () => (await call(postConsent, { sessao: await session(), atribuicao: true, textos: { atribuicao: 1 }, referencia: 'cmp-1' })).body.data as { comprovante: string }
const visit = (id: string, extra: Record<string, unknown> = {}) => ({ id, em: new Date(Date.now() + 1).toISOString(), pagina: '/oferta', utm: { source: 'google', medium: 'cpc', campaign: 'verao', id: 'ID-verao' }, cliques: { gclid: 'clique-secreto' }, ...extra })
async function issue(solicitacao: string, options: { comprovante?: string; visitas?: unknown[] } = {}) {
  const comprovante = options.comprovante ?? (await consent()).comprovante
  const response = await call(postReference, { sessao: await session(), botao: 'orcamento', solicitacao, atribuicao: { comprovante, visitas: options.visitas ?? [visit('visita-01')] } })
  return { ...response, comprovante, codigo: response.body.data?.referencia as string }
}
const ID = (letter: string) => letter.repeat(20)

/** Mensagem já gravada, com a oportunidade resolvida: o ponto em que a associação começa. */
async function receive(codigos: string[], options: { criado?: boolean; leadId?: Types.ObjectId; contactId?: Types.ObjectId; ref?: string; recebidaEm?: Date } = {}) {
  const [_id, conversationId] = [new Types.ObjectId(), new Types.ObjectId()]
  const { criado = true, leadId = new Types.ObjectId(), contactId = new Types.ObjectId(), ref = 'PN1', recebidaEm = new Date() } = options
  await Contact.collection.insertOne({ _id: contactId, companyId, nome: 'Maria', celular: '5545999887766', clientId: null, optOutEm: null } as never)
  await Conversation.collection.insertOne({ _id: conversationId, companyId, contactId, whatsappNumberId: NUMBER } as never)
  if (!options.leadId) await Lead.collection.insertOne({ _id: leadId, companyId, contactId, clientId: null, etapa: 'lead', mensagemOrigemId: criado ? _id : null, createdAt: new Date() } as never)
  const referencia = await referenceCandidate({ companyId: String(companyId), numberId: String(NUMBER), telefone: null, from: String(contactId), codigos })
  await Message.collection.insertOne({
    _id, companyId, conversationId, direcao: 'entrada', autor: 'cliente', tipo: 'text', conteudo: { texto: 'Olá' }, enviadaEm: recebidaEm, recebidaEm, roteamento: { phoneNumberId: ref },
    marketing: { estado: 'pendente', resolvida: true, leadId, criado, origem: null, evidencia: null, referencia, tentativas: 0 },
  } as never)
  return { messageId: _id, leadId, contactId, settle: (now?: Date) => settleOrigin(_id, companyId, ...(now ? [now] : []) as []) }
}
const stored = () => MarketingWhatsAppReference.findOne({ companyId }).lean()

describe.skipIf(!URI)('referência do WhatsApp no MongoDB real', () => {
  beforeAll(async () => {
    process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
    mocks.companyId = String(companyId)
    await mongoose.connect(URI!, { dbName: `zc97_${Date.now()}_${process.pid}`, autoIndex: false })
    await marketingOriginMigration.run()
    await marketingSitesMigration.run()
    await marketingWhatsAppReferencesMigration.run()
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  beforeEach(async () => {
    mocks.destino = {}
    for (const model of Object.values(mongoose.models)) await model.collection.deleteMany({})
    const now = new Date()
    const audit = { versao: 1, createdBy: 'a', updatedBy: 'a', createdAt: now, updatedAt: now }
    await MarketingSettings.create({ companyId, ativo: true, ativadoEm: now, finalidades: ['atribuicao'], textos: [{ versao: 1, finalidade: 'atribuicao', texto: 'Autoriza?', criadoEm: now, criadoPor: 'a' }], versao: 1 })
    await MarketingSite.create({ _id: siteId, companyId, publicId: 'site-publico', nome: 'Site', origens: [ORIGIN], ativo: true, ...audit })
    await MarketingWhatsAppButton.create({ companyId, siteId, identificador: 'orcamento', nome: 'Orçamento', whatsappNumberId: NUMBER, mensagem: 'Olá', ativo: true, configuradoEm: now, ...audit })
  })

  it('a migração cria os índices e repete sem erro', async () => {
    await marketingWhatsAppReferencesMigration.run()
    for (const { model, specs } of whatsappReferenceIndexPlan()) {
      const keys = (await model.collection.listIndexes().toArray()).map((index) => JSON.stringify(index.key))
      for (const spec of specs) expect(keys, model.modelName).toContain(JSON.stringify(spec.key))
    }
  })

  it('a migração marca uma vez quem participou de uma travessia da ZC-94', async () => {
    const legacy = (manifestacaoId: string, usos: number) => ({ companyId, manifestacaoId, revogadaEm: null, usos, expiraEm: new Date(Date.now() + 86_400_000) })
    await MarketingWebManifestation.collection.insertMany([legacy('saida', 2), legacy('destino', 3), legacy('aberta', 1), legacy('formulario', 2)] as never[])
    await MarketingSubmission.collection.insertOne({ companyId, siteId, identificador: 'envio', atribuicao: { estado: 'feita', dados: null, manifestacaoId: 'formulario' } } as never)
    const { comprovante } = await issue(ID('z'))
    const marks = async () => Object.fromEntries((await MarketingWebManifestation.find({ companyId }).lean()).map((item) => [item.manifestacaoId.length > 12 ? 'nova' : item.manifestacaoId, item.travessiaAnterior ?? null]))
    await marketingWhatsAppReferencesMigration.run()
    const expected = { saida: true, destino: true, aberta: false, formulario: false, nova: null }
    expect(await marks()).toEqual(expected)
    // Usos posteriores à atualização não mudam a marca no boot seguinte.
    for (const letter of ['x', 'y']) await issue(ID(letter), { comprovante })
    await MarketingWebManifestation.updateMany({ companyId }, { $inc: { usos: 5 } })
    await marketingWhatsAppReferencesMigration.run()
    expect(await marks()).toEqual(expected)
  })

  it('emite sem gravar o código nem os cliques em claro, e a conversa vira aquisição pelo site', async () => {
    const { status, codigo } = await issue(ID('a'))
    expect([status, codigo]).toEqual([200, expect.stringMatching(/^[0-9A-Z]{10}$/)])
    expect(JSON.stringify(await stored())).not.toMatch(new RegExp(`${codigo}|clique-secreto`))
    const { leadId, messageId, settle } = await receive([codigo])
    expect(await settle()).toBe(true)
    const interaction = await MarketingInteraction.findOne({ companyId }).lean()
    expect(interaction).toMatchObject({ canal: 'whatsapp_site', classificacao: 'campanha_site', natureza: 'aquisicao', campanha: { nome: 'verao' }, leadId })
    expect(String(interaction?.vinculo?.messageId)).toBe(String(messageId))
    expect(await stored()).toMatchObject({ estado: 'usada', dados: null })
    expect((await Lead.findById(leadId).lean())?.origemMarketing?.aquisicao?.classificacao).toBe('campanha_site')
    expect((await Message.findById(messageId).lean())?.marketing).toMatchObject({ estado: 'feito', referencia: null })
    expect(await MarketingWhatsAppButton.findOne({ companyId }).lean()).toMatchObject({ emitidas: 1, vinculadas: 1 })
    expect(await MarketingConsent.countDocuments({ companyId, referenciaId: { $type: 'objectId' } })).toBe(1)
  })

  it('a mesma solicitação, repetida e simultânea, devolve um código só; com outra visita é conflito', async () => {
    const { comprovante } = await consent()
    const visitas = [visit('visita-01')]
    const all = await Promise.all([1, 2, 3, 4].map(() => issue(ID('b'), { comprovante, visitas })))
    expect(new Set(all.map((item) => item.codigo)).size).toBe(1)
    expect(await MarketingWhatsAppReference.countDocuments({ companyId })).toBe(1)
    expect((await issue(ID('b'), { comprovante, visitas: [visit('visita-99')] })).status).toBe(409)
  })

  it('duas mensagens ao mesmo tempo com o mesmo código: só uma fica com a origem', async () => {
    const { codigo } = await issue(ID('c'))
    const [first, second] = [await receive([codigo]), await receive([codigo])]
    await Promise.all([first.settle(), second.settle()])
    // Quem perdeu a corrida pode ter ficado pendente: a retomada encerra.
    await Promise.all([first.settle(), second.settle()])
    expect(await MarketingInteraction.countDocuments({ companyId })).toBe(1)
    expect(await MarketingWhatsAppButton.findOne({ companyId }).lean()).toMatchObject({ vinculadas: 1 })
    expect(await Message.countDocuments({ companyId, 'marketing.estado': 'feito' })).toBe(2)
  })

  it.each([
    ['chegou por outro número', { ref: 'PN2' }, 'pendente'],
    ['chegou depois do prazo', { recebidaEm: new Date(Date.now() + 25 * 3_600_000) }, 'pendente'],
  ])('%s: a conversa segue sem origem e a referência não é consumida', async (_caso, options, estado) => {
    const { codigo } = await issue(ID('d'))
    const { settle, leadId } = await receive([codigo], options)
    expect(await settle()).toBe(true)
    expect(await MarketingInteraction.countDocuments({ companyId })).toBe(0)
    expect((await stored())?.estado).toBe(estado)
    expect(await Lead.countDocuments({ _id: leadId })).toBe(1)
  })

  it('duas referências na mensagem: nenhuma é escolhida', async () => {
    const { comprovante } = await consent()
    const one = await issue(ID('e'), { comprovante })
    const two = await issue(ID('f'), { comprovante })
    expect(await (await receive([one.codigo, two.codigo])).settle()).toBe(true)
    expect(await MarketingInteraction.countDocuments({ companyId })).toBe(0)
    expect(await MarketingWhatsAppReference.countDocuments({ companyId, estado: 'pendente' })).toBe(2)
  })

  it('revogada antes da mensagem, a referência não vincula e perde a origem', async () => {
    const { codigo, comprovante } = await issue(ID('g'))
    await call(postRevoke, { comprovante })
    expect(await stored()).toMatchObject({ estado: 'revogada', dados: null })
    await (await receive([codigo])).settle()
    expect(await MarketingInteraction.countDocuments({ companyId })).toBe(0)
    expect((await issue(ID('h'), { comprovante })).codigo).toBeNull()
  })

  it('revogada depois do vínculo, a origem sai da jornada', async () => {
    const { codigo, comprovante } = await issue(ID('i'))
    const { settle, leadId } = await receive([codigo])
    await settle()
    await call(postRevoke, { comprovante })
    expect(await MarketingInteraction.countDocuments({ companyId, bloqueadaEm: null })).toBe(0)
    expect((await Lead.findById(leadId).lean())?.origemMarketing?.aquisicao?.classificacao ?? 'desconhecida').not.toBe('campanha_site')
  })

  it('oportunidade já aberta recebe a interação como posterior', async () => {
    const { codigo } = await issue(ID('j'))
    await (await receive([codigo], { criado: false })).settle()
    expect((await MarketingInteraction.findOne({ companyId }).lean())?.natureza).toBe('posterior')
  })

  it('anúncio de WhatsApp confirmado pela Meta continua sendo a aquisição; a visita entra como posterior', async () => {
    const { codigo } = await issue(ID('o'))
    const { messageId } = await receive([codigo])
    const message = await Message.findById(messageId).lean()
    expect(await redeemReference(message as never, 'anuncio_whatsapp')).toBe(true)
    expect((await MarketingInteraction.findOne({ companyId }).lean())?.natureza).toBe('posterior')
    // Repetir depois de uma queda reconhece o próprio vínculo.
    expect(await redeemReference(message as never, 'anuncio_whatsapp')).toBe(true)
    expect(await MarketingInteraction.countDocuments({ companyId })).toBe(1)
  })

  it('visita que já veio por formulário não se repete: só ganha o vínculo com a conversa', async () => {
    const { codigo } = await issue(ID('p'))
    const { settle, leadId } = await receive([codigo], { criado: false })
    await MarketingInteraction.collection.insertOne({ companyId, leadId, chave: 'web:x', canal: 'site', classificacao: 'campanha_site', natureza: 'aquisicao', web: { visitaId: 'visita-01', siteNome: 'Site' }, ocorridaEm: new Date(), recebidaEm: new Date(), venceEm: new Date(Date.now() + 86_400_000), politicaVersao: 0, bloqueadaEm: null } as never)
    expect(await settle()).toBe(true)
    const all = await MarketingInteraction.find({ companyId }).lean()
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({ canal: 'site', natureza: 'aquisicao', vinculo: { em: expect.any(Date) } })
  })

  it('sem campanha, com o botão pausado ou com o número desativado não emite; botão de fora é 404', async () => {
    expect((await issue(ID('k'), { visitas: [visit('visita-02', { utm: {}, cliques: {} })] })).codigo).toBeNull()
    mocks.destino = { ativo: false }
    expect((await issue(ID('l'))).codigo).toBeNull()
    mocks.destino = {}
    await MarketingWhatsAppButton.updateOne({ companyId }, { $set: { ativo: false } })
    expect((await issue(ID('m'))).codigo).toBeNull()
    expect(await MarketingWhatsAppReference.countDocuments({ companyId })).toBe(0)
    await MarketingWhatsAppButton.deleteMany({ companyId })
    expect((await issue(ID('n'))).status).toBe(404)
    expect((await call(getConfig, undefined, 'outra')).status).toBe(404)
  })
})
