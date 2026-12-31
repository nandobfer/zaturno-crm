import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'
import { NextRequest } from 'next/server'

/**
 * Ativação da Meta Ads (ZC-99) pelas rotas reais, contra um MongoDB REAL: auditoria na mesma transação e disputa entre
 * vínculos. Só roda com `MONGODB_TEST_URI` (replica set); usa um banco descartável.
 */

const URI = process.env.MONGODB_TEST_URI
const mocks = vi.hoisted(() => ({ ctx: null as unknown }))
vi.mock('@/auth', () => ({ auth: async () => ({ user: { id: 'a1', sessionVersion: 1, loginId: 'login-1' } }) }))
vi.mock('@/lib/auth/server', async () => ({ ...(await vi.importActual<object>('@/lib/auth/errors')), requireCompany: async () => mocks.ctx, getAuthContext: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: vi.fn(), publishToChannels: vi.fn() }))
vi.mock('@/features/marketing/services/access', () => ({ assertCanConfigureMarketing: vi.fn(), assertCanManageSends: vi.fn(), assertCanReadSettings: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({ ...(await original<object>()), marketingPlanAvailability: async () => ({ available: true, reason: null }) }))

import * as activate from '@/app/api/[slug]/marketing/meta-ads/connections/[connectionId]/activate/route'
import * as confirmation from '@/app/api/[slug]/marketing/meta-ads/connections/[connectionId]/activate/confirmation/route'
import { AuditLog } from '@/lib/db/models/AuditLog'
import { MarketingActivationAudit } from '@/lib/db/models/MarketingActivationAudit'
import { MarketingEventDefinition } from '@/lib/db/models/MarketingEventDefinition'
import { MarketingMetaWebConnection } from '@/lib/db/models/MarketingMetaWebConnection'
import { MarketingSettings } from '@/lib/db/models/MarketingSettings'
import { MarketingSite } from '@/lib/db/models/MarketingSite'
import { marketingMetaWebMigration } from '@/lib/db/migrations/marketing-meta-web'
import { companyCtx } from '../../helpers/auth'

const companyId = new Types.ObjectId()
const [siteId, definitionId] = [new Types.ObjectId(), new Types.ObjectId()]
const past = new Date(Date.now() - 3_600_000)
type Handler = (req: NextRequest, context: { params: Promise<{ slug: string; connectionId: string }> }) => Promise<Response>
async function post(handler: unknown, connectionId: Types.ObjectId, body: object) {
  const req = new NextRequest('http://x/api/acme', { method: 'POST', headers: { origin: 'http://x', 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const response = await (handler as Handler)(req, { params: Promise.resolve({ slug: 'acme', connectionId: String(connectionId) }) })
  return { status: response.status, body: (await response.json()) as { data: { confirmacao: string } } }
}
const confirm = async (id: Types.ObjectId) => (await post(confirmation.POST, id, { revisao: 1 })).body.data.confirmacao
async function connect(datasetId: string) {
  const _id = new Types.ObjectId()
  await MarketingMetaWebConnection.collection.insertOne({
    _id, companyId, nome: `Vínculo ${datasetId}`, contaAnuncios: '55555', empresaMetaId: '88888', datasetId, credencial: { valor: 'token' }, credencialEm: past, siteIds: [siteId], semSite: false, pixel: { modo: 'ausente', pixelId: null }, modo: 'simulacao', ativadaEm: null, atencao: null,
    verificacao: { em: past, aprovada: true, itens: [] }, ultimoTeste: null, usadaEm: null, confirmacaoAtivacao: null, mapeamentos: [{ eventoMeta: 'Lead', definitionId, desde: past, ate: null }], revisao: 1, createdBy: 'a', updatedBy: 'a', createdAt: past, updatedAt: past,
  } as never)
  return _id
}
const read = (_id: Types.ObjectId) => MarketingMetaWebConnection.findOne({ _id, companyId }).lean()

describe.skipIf(!URI)('ativação no MongoDB real', () => {
  beforeAll(async () => {
    mocks.ctx = { ...companyCtx(['diretoria']), companyId: String(companyId), can: () => true }
    await mongoose.connect(URI!, { dbName: `zc99_ativacao_${Date.now()}_${process.pid}`, autoIndex: false })
    // Como em produção: a trilha é capped e recusa escrita em transação.
    await AuditLog.createCollection()
    await marketingMetaWebMigration.run()
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  beforeEach(async () => {
    vi.restoreAllMocks()
    for (const model of [MarketingActivationAudit, MarketingEventDefinition, MarketingMetaWebConnection, MarketingSettings, MarketingSite]) await model.collection.deleteMany({})
    await MarketingSettings.create({ companyId, ativo: true, ativadoEm: past, finalidades: ['atribuicao', 'compartilhamento'], textos: [], versao: 1 })
    await MarketingSite.collection.insertOne({ _id: siteId, companyId, nome: 'Loja', ativo: true } as never)
    await MarketingEventDefinition.collection.insertOne({ _id: definitionId, companyId, chave: 'form', nome: 'Formulário', acontecimento: 'submissao_site', referencia: `site:${String(siteId)}`, ativo: true, versao: 1 } as never)
  })

  it('a decisão é gravada com a ativação e chega à trilha', async () => {
    const id = await connect('77777')
    expect((await post(activate.POST, id, { revisao: 1, confirmacao: await confirm(id) })).status).toBe(200)
    const staged = (await MarketingActivationAudit.find({ companyId }).lean())[0]!
    expect(staged).toMatchObject({ conexaoId: id, revisao: 2, acao: 'ativacao', copiadaEm: expect.any(Date) })
    expect(await AuditLog.findById(staged._id).lean()).toMatchObject({ entidadeId: String(id), dadosNovos: { operacao: 'ativacao' } })
  })

  it('auditoria recusada desfaz a ativação e devolve a confirmação', async () => {
    const id = await connect('77777')
    const confirmacao = await confirm(id)
    vi.spyOn(MarketingActivationAudit, 'create').mockRejectedValueOnce(new Error('fora do ar'))
    expect((await post(activate.POST, id, { revisao: 1, confirmacao })).status).toBe(500)
    expect(await read(id)).toMatchObject({ modo: 'simulacao', revisao: 1, confirmacaoAtivacao: { revisao: 1 } })
    expect((await post(activate.POST, id, { revisao: 1, confirmacao })).status).toBe(200)
  })

  it('dois vínculos do mesmo site e evento ao mesmo tempo: só um ativa', async () => {
    for (let round = 0; round < 5; round++) {
      await MarketingMetaWebConnection.collection.deleteMany({})
      const ids = [await connect('77777'), await connect('99999')]
      const proofs = [await confirm(ids[0]!), await confirm(ids[1]!)]
      const answers = await Promise.all(ids.map((id, index) => post(activate.POST, id, { revisao: 1, confirmacao: proofs[index] })))
      const statuses = answers.map((item) => item.status).sort()
      expect(statuses[0]).toBe(200)
      expect([409, 422]).toContain(statuses[1])
      expect(await MarketingMetaWebConnection.countDocuments({ companyId, modo: 'transmissao' })).toBe(1)
    }
    expect(await MarketingActivationAudit.countDocuments({ companyId })).toBe(5)
  })

  it('o mesmo pedido em paralelo ativa uma vez e audita uma vez', async () => {
    const id = await connect('77777')
    const confirmacao = await confirm(id)
    const statuses = (await Promise.all([1, 2].map(() => post(activate.POST, id, { revisao: 1, confirmacao })))).map((item) => item.status).sort()
    expect(statuses[0]).toBe(200)
    expect(statuses[1]).toBeGreaterThanOrEqual(403)
    expect(await MarketingActivationAudit.countDocuments({ companyId })).toBe(1)
  })
})
