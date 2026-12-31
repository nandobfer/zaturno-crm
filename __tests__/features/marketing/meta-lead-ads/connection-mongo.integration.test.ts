import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'
import { toRoleLike } from '@nandobfer/perfix'

/** Conexão das páginas contra um MongoDB REAL (ZC-96): uso único, isolamento e desconexão. Só roda com `MONGODB_TEST_URI`. */
const URI = process.env.MONGODB_TEST_URI
const mocks = vi.hoisted(() => ({ exchange: vi.fn(), missing: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn(), forms: vi.fn(), audit: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: vi.fn() }))
vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: async () => ({ zaturnoAppId: '1', zaturnoAppSecret: 's', leadAdsConfigId: '2', leadAdsVerifyToken: 'v' }) }))
vi.mock('@/features/marketing/services/access', async (original) => ({ ...(await original<object>()), assertCanConfigureMarketing: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({ ...(await original<object>()), loadMarketingSettings: async () => ({ ativo: true, finalidades: [], textos: [] }), marketingPlanAvailability: async () => ({ available: true, reason: null }) }))
vi.mock('@/features/marketing/meta-lead-ads/graph/api', async (original) => ({
  ...(await original<object>()),
  exchangeLeadAdsCode: mocks.exchange,
  missingScopes: mocks.missing,
  listAuthorizedPages: async () => ({ ok: true, data: [{ id: '10', nome: 'Loja', token: 'token-da-pagina' }] }),
  listPageForms: mocks.forms,
  subscribeLeadgen: mocks.subscribe,
  unsubscribeLeadgen: mocks.unsubscribe,
}))

import { MarketingMetaForm } from '@/lib/db/models/MarketingMetaForm'
import { MarketingMetaPage } from '@/lib/db/models/MarketingMetaPage'
import { MarketingMetaReceipt } from '@/lib/db/models/MarketingMetaReceipt'
import { MarketingMetaSession } from '@/lib/db/models/MarketingMetaSession'
import { marketingMetaLeadAdsMigration } from '@/lib/db/migrations/marketing-meta-lead-ads'
import type { CompanyContext } from '@/lib/auth/context'
import { completeAuthorization, connectPage, disconnectPage, markPageForReconnection, startAuthorization, verifyPage } from '@/features/marketing/meta-lead-ads/services/connection-service'

const ROLE = toRoleLike({ id: 'r', slug: 'r', nome: 'r', posicao: 0, permissoes: ['*'] })
const person = (companyId = String(new Types.ObjectId()), userId = 'ana') => ({ companyId, auth: { userId, authId: userId, roles: [ROLE] }, can: () => true, scope: async () => ({ allowed: true, dimensions: {} }) }) as unknown as CompanyContext
async function connect(ctx: CompanyContext) {
  const { sessaoId } = await startAuthorization(ctx)
  await completeAuthorization(ctx, { sessaoId, code: 'c' })
  return connectPage(ctx, { sessaoId, pageId: '10' })
}

describe.skipIf(!URI)('conexão das páginas da Meta no MongoDB real', () => {
  beforeAll(async () => {
    vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', 'chave-de-teste')
    await mongoose.connect(URI!, { dbName: `zc96_connection_${Date.now()}_${process.pid}`, autoIndex: false })
    await marketingMetaLeadAdsMigration.run()
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
    vi.unstubAllEnvs()
  })
  beforeEach(async () => {
    vi.clearAllMocks()
    for (const model of [MarketingMetaForm, MarketingMetaPage, MarketingMetaReceipt, MarketingMetaSession]) await model.collection.deleteMany({})
    mocks.exchange.mockResolvedValue({ ok: true, data: 'token-da-pessoa' })
    mocks.missing.mockResolvedValue({ ok: true, data: [] })
    mocks.subscribe.mockResolvedValue({ ok: true, data: true })
    mocks.forms.mockResolvedValue({ ok: true, data: [{ formId: '20', nome: 'Pedido', situacaoMeta: 'ACTIVE', perguntas: [], avisos: [] }] })
  })

  it('conecta sem devolver nem guardar credencial em claro, e o formulário nasce pausado', async () => {
    const ctx = person()
    const { sessaoId } = await startAuthorization(ctx)
    const pages = await completeAuthorization(ctx, { sessaoId, code: 'c' })
    expect(pages).toEqual([{ pageId: '10', nome: 'Loja', conectada: false }])
    await connectPage(ctx, { sessaoId, pageId: '10' })
    expect(await MarketingMetaPage.findOne().lean()).toMatchObject({ estado: 'operacional', pageId: '10' })
    expect(await MarketingMetaForm.findOne().lean()).toMatchObject({ formId: '20', ativo: false, configuracao: null })
    const everywhere = JSON.stringify([await MarketingMetaPage.find().lean(), await MarketingMetaSession.find().lean(), mocks.audit.mock.calls])
    expect(everywhere).not.toMatch(/token-da-pagina|token-da-pessoa/)
  })

  it('a autorização vale uma vez, para a mesma pessoa e empresa, e por pouco tempo', async () => {
    const ctx = person()
    const { sessaoId } = await startAuthorization(ctx)
    const input = { sessaoId, code: 'c' }
    await expect(completeAuthorization(person(ctx.companyId, 'bia'), input)).rejects.toMatchObject({ status: 410 })
    await expect(completeAuthorization(person(), input)).rejects.toMatchObject({ status: 410 })
    await expect(completeAuthorization(ctx, input, new Date(Date.now() + 11 * 60_000))).rejects.toMatchObject({ status: 410 })
    expect(mocks.exchange).not.toHaveBeenCalled()
    await completeAuthorization(ctx, input)
    await expect(completeAuthorization(ctx, input)).rejects.toMatchObject({ status: 410 })
    expect(mocks.exchange).toHaveBeenCalledOnce()
  })

  it('permissão que falta ou assinatura não confirmada não deixa página operacional', async () => {
    mocks.missing.mockResolvedValueOnce({ ok: true, data: ['leads_retrieval'] })
    await expect(connect(person())).rejects.toMatchObject({ status: 422, code: 'META_PERMISSIONS_MISSING' })
    mocks.subscribe.mockResolvedValueOnce({ ok: true, data: false })
    await expect(connect(person())).rejects.toMatchObject({ status: 422, code: 'META_SUBSCRIPTION_FAILED' })
    mocks.forms.mockResolvedValueOnce({ ok: false, falha: 'temporaria' })
    await expect(connect(person())).rejects.toBeInstanceOf(Error)
    expect(await MarketingMetaPage.countDocuments({ estado: 'operacional' })).toBe(0)
    mocks.forms.mockResolvedValueOnce({ ok: true, data: [] })
    await connect(person())
    expect(await MarketingMetaPage.countDocuments({ estado: 'operacional' })).toBe(1)
  })

  it('desconectar apaga o acesso, pausa e cancela só o da empresa; a assinatura sai com a última empresa', async () => {
    const [a, b] = [person(), person()]
    const first = await connect(a)
    const second = await connect(b)
    await MarketingMetaForm.updateMany({}, { $set: { ativo: true } })
    const receipt = (companyId: string) => ({ companyId, chave: 'k', pageId: '10', formId: '20', submetidaEm: new Date(), recebidaEm: new Date(), estado: 'retentativa', proximaEm: new Date(), expiraEm: new Date(Date.now() + 1e6), apagarEm: new Date(Date.now() + 1e7) })
    await MarketingMetaReceipt.create([receipt(a.companyId), receipt(b.companyId)])
    await expect(disconnectPage(b, first.id)).rejects.toMatchObject({ status: 404 })
    await disconnectPage(a, first.id)
    expect(await MarketingMetaPage.findById(first.id).lean()).toMatchObject({ estado: 'desconectada', accessToken: null })
    expect([(await MarketingMetaForm.findOne({ companyId: a.companyId }).lean())!.ativo, (await MarketingMetaForm.findOne({ companyId: b.companyId }).lean())!.ativo]).toEqual([false, true])
    expect([(await MarketingMetaReceipt.findOne({ companyId: a.companyId }).lean())!.estado, (await MarketingMetaReceipt.findOne({ companyId: b.companyId }).lean())!.estado]).toEqual(['cancelado', 'retentativa'])
    expect(mocks.unsubscribe).not.toHaveBeenCalled()
    await disconnectPage(b, second.id)
    expect(mocks.unsubscribe).toHaveBeenCalledOnce()
  })

  it('verificação que termina depois de outra consulta parar a página devolve o recebimento à fila', async () => {
    const ctx = person()
    const page = await connect(ctx)
    await MarketingMetaReceipt.create({ companyId: ctx.companyId, chave: 'k', pageId: '10', formId: '20', submetidaEm: new Date(), recebidaEm: new Date(), estado: 'processando', expiraEm: new Date(Date.now() + 1e6), apagarEm: new Date(Date.now() + 1e7) })
    // Durante a espera da Meta, a fila recebe uma recusa: marca a página e estaciona o recebimento.
    mocks.forms.mockImplementationOnce(async () => {
      await markPageForReconnection((await MarketingMetaPage.findOne().lean())!, 'acesso')
      await MarketingMetaReceipt.updateOne({}, { $set: { estado: 'reconexao' } })
      return { ok: true, data: [] }
    })
    await verifyPage(ctx, page.id)
    expect((await MarketingMetaPage.findOne().lean())!.estado).toBe('operacional')
    expect(await MarketingMetaReceipt.findOne().lean()).toMatchObject({ estado: 'retentativa', proximaEm: expect.any(Date) })
  })

  it('reconectar mantém o formulário configurado e devolve à fila o que esperava acesso', async () => {
    const ctx = person()
    const page = await connect(ctx)
    await MarketingMetaForm.updateOne({}, { $set: { ativo: true } })
    await MarketingMetaPage.updateOne({}, { $set: { estado: 'reconectar' } })
    await MarketingMetaReceipt.create({ companyId: ctx.companyId, chave: 'k', pageId: '10', formId: '20', submetidaEm: new Date(), recebidaEm: new Date(), estado: 'reconexao', expiraEm: new Date(Date.now() + 1e6), apagarEm: new Date(Date.now() + 1e7) })
    expect((await connect(ctx)).id).toBe(page.id)
    expect((await MarketingMetaForm.findOne().lean())!.ativo).toBe(true)
    expect(await MarketingMetaReceipt.findOne().lean()).toMatchObject({ estado: 'retentativa', proximaEm: expect.any(Date) })
  })
})
