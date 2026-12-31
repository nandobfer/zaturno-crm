import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'

/**
 * Conexão com o Google (ZC-98) contra um MongoDB REAL: uso único da autorização, renovação em disputa e desconexão. Só
 * roda com `MONGODB_TEST_URI` (replica set); usa um banco descartável e apaga-o ao final.
 */

const URI = process.env.MONGODB_TEST_URI
const HOUR = 3_600_000
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/channels', async (original) => ({ ...(await original<object>()), publishCompanyEvent: vi.fn(), publishToChannels: vi.fn() }))
vi.mock('@/lib/integrations/config', async (original) => ({ ...(await original<object>()), getIntegrationConfig: async () => ({ googleAdsClientId: 'cliente', googleAdsClientSecret: 'segredo' }) }))
vi.mock('@/features/marketing/services/settings-service', async (original) => ({ ...(await original<object>()), marketingPlanAvailability: async () => ({ available: true, reason: null }) }))

import { encryptSecret } from '@/lib/crypto/secretBox'
import { recordAudit } from '@/lib/audit/record'
import { MarketingGoogleConnection } from '@/lib/db/models/MarketingGoogleConnection'
import { MarketingGoogleOAuthState } from '@/lib/db/models/MarketingGoogleOAuthState'
import { marketingGoogleAdsMigration } from '@/lib/db/migrations/marketing-google-ads'
import type { CompanyContext } from '@/lib/auth/context'
import { GOOGLE_ADS_SCOPES } from '@/features/marketing/google-ads/constants'
import { consumeState, disconnect, finishAuthorization, startAuthorization } from '@/features/marketing/google-ads/services/connection-service'
import { accessTokenOf, ConnectionUnavailable, TokenBusy } from '@/features/marketing/google-ads/services/tokens'

const companyId = new Types.ObjectId()
const userId = String(new Types.ObjectId())
const ctx = (company = companyId) =>
  ({
    companyId: String(company), company: { slug: 'acme' }, auth: { userId, authId: 'a', user: { nome: 'Ana' } }, can: () => true,
    scopedFilter: async () => ({}), scope: async () => ({ allowed: true, dimensions: {} }),
  }) as unknown as CompanyContext

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const idToken = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`
let sub = 'pessoa-1'
let scope = GOOGLE_ADS_SCOPES.join(' ')
let refresh: () => Response | Promise<Response>
let urls: string[] = []

async function begin(conexaoId: string | null = null) {
  const { url, sessao } = await startAuthorization(ctx(), conexaoId)
  return { state: new URL(url).searchParams.get('state')!, sessao, url: new URL(url) }
}
async function connect(conexaoId: string | null = null) {
  const { state, sessao } = await begin(conexaoId)
  return finishAuthorization(ctx(), (await consumeState({ state, sessao, userId }))!, 'codigo')
}
const seedConnection = (company: Types.ObjectId, extra: Record<string, unknown> = {}) =>
  MarketingGoogleConnection.create({
    companyId: company, rotulo: 'Conta Google', situacao: 'ativa', titularHash: 'mesma-conta', refreshToken: encryptSecret('refresh'), accessToken: null, accessVenceEm: null, contas: [], acoes: [], versao: 1, createdBy: 'a', createdAt: new Date(), updatedBy: 'a',
    updatedAt: new Date(), ...extra,
  })

describe.skipIf(!URI)('conexão com o Google no MongoDB real', () => {
  beforeAll(async () => {
    process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
    process.env.NEXT_PUBLIC_APP_URL = 'https://crm.test'
    await mongoose.connect(URI!, { dbName: `zc98_conexao_${Date.now()}_${process.pid}`, autoIndex: false })
    await marketingGoogleAdsMigration.run()
  })
  afterAll(async () => {
    vi.unstubAllGlobals()
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  beforeEach(async () => {
    for (const model of Object.values(mongoose.models)) await model.collection.deleteMany({})
    vi.mocked(recordAudit).mockClear()
    ;[sub, scope, urls] = ['pessoa-1', GOOGLE_ADS_SCOPES.join(' '), []]
    refresh = () => json({ access_token: 'renovado', expires_in: 3600 })
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      urls.push(String(url))
      if (String(url).endsWith('/token')) {
        const params = new URLSearchParams(String(init?.body))
        return params.get('grant_type') === 'refresh_token' ? refresh() : json({ access_token: 'acesso', refresh_token: 'refresh-novo', expires_in: 3600, scope, id_token: idToken(sub) })
      }
      return json({ resourceNames: [] })
    })
  })

  it('a autorização vale uma vez, só para a mesma pessoa e o mesmo navegador, e guarda só impressões', async () => {
    const { state, sessao, url } = await begin()
    expect(url.searchParams.get('redirect_uri')).toBe('https://crm.test/api/integrations/marketing/google-ads/callback')
    const stored = JSON.stringify(await MarketingGoogleOAuthState.find().lean())
    for (const secret of [state, sessao]) expect(stored).not.toContain(secret)
    expect(await consumeState({ state, sessao: 'outro-navegador', userId })).toBeNull()
    expect(await consumeState({ state, sessao, userId: String(new Types.ObjectId()) })).toBeNull()
    const both = await Promise.all([consumeState({ state, sessao, userId }), consumeState({ state, sessao, userId })])
    expect(both.filter(Boolean)).toHaveLength(1)
  })

  it('autorização vencida ou de outra empresa não conecta', async () => {
    const first = await begin()
    await MarketingGoogleOAuthState.updateMany({}, { $set: { expiraEm: new Date(Date.now() - 1000) } })
    expect(await consumeState({ ...first, userId })).toBeNull()
    const second = await begin()
    const pending = await consumeState({ ...second, userId })
    await expect(finishAuthorization(ctx(new Types.ObjectId()), pending!, 'codigo')).rejects.toMatchObject({ status: 404 })
    expect(await MarketingGoogleConnection.countDocuments()).toBe(0)
  })

  it('conecta com os tokens cifrados e sem eles na auditoria; sem todas as permissões não conecta', async () => {
    scope = GOOGLE_ADS_SCOPES[0]
    expect(await connect()).toBe('permissoes')
    expect(await MarketingGoogleConnection.countDocuments()).toBe(0)
    scope = GOOGLE_ADS_SCOPES.join(' ')
    expect(await connect()).toBe('conectado')
    const exposed = JSON.stringify([await MarketingGoogleConnection.find().lean(), vi.mocked(recordAudit).mock.calls])
    for (const secret of ['refresh-novo', '"acesso"', 'pessoa-1']) expect(exposed).not.toContain(secret)
  })

  it('reconectar mantém a mesma conexão; com outra conta Google é recusado', async () => {
    await connect()
    const before = (await MarketingGoogleConnection.findOne().lean())!
    await MarketingGoogleConnection.updateOne({ _id: before._id }, { $set: { situacao: 'reconectar' } })
    sub = 'pessoa-2'
    expect(await connect(String(before._id))).toBe('conta_diferente')
    sub = 'pessoa-1'
    expect(await connect(String(before._id))).toBe('conectado')
    const all = await MarketingGoogleConnection.find().lean()
    expect(all.map((item) => [String(item._id), item.situacao])).toEqual([[String(before._id), 'ativa']])
  })

  it('renovação em disputa chama o Google uma vez; autorização encerrada pede reconexão', async () => {
    const connection = await seedConnection(companyId)
    const results = await Promise.allSettled([accessTokenOf(companyId, connection._id), accessTokenOf(companyId, connection._id)])
    expect(urls).toHaveLength(1)
    for (const result of results) expect(result.status === 'fulfilled' ? result.value : result.reason).toSatisfy((value: unknown) => value === 'renovado' || value instanceof TokenBusy)
    await MarketingGoogleConnection.updateOne({ _id: connection._id }, { $set: { accessVenceEm: new Date(Date.now() - HOUR) } })
    refresh = () => json({ error: 'invalid_grant' }, 400)
    await expect(accessTokenOf(companyId, connection._id)).rejects.toBeInstanceOf(ConnectionUnavailable)
    expect(await MarketingGoogleConnection.findById(connection._id).lean()).toMatchObject({ situacao: 'reconectar' })
  })

  it('desconectar durante a renovação não ressuscita o acesso', async () => {
    const connection = await seedConnection(companyId)
    refresh = async () => {
      await disconnect(ctx(), String(connection._id))
      return json({ access_token: 'renovado', expires_in: 3600 })
    }
    await expect(accessTokenOf(companyId, connection._id)).rejects.toBeInstanceOf(TokenBusy)
    expect(await MarketingGoogleConnection.findById(connection._id).lean()).toMatchObject({ situacao: 'revogada', accessToken: null, refreshToken: null })
  })

  it('a concessão no Google só cai quando nenhuma outra empresa usa a mesma conta', async () => {
    const [own, other] = [await seedConnection(companyId), await seedConnection(new Types.ObjectId())]
    expect(await disconnect(ctx(), String(own._id))).toEqual({ concessaoMantida: true })
    expect(urls).toEqual([])
    expect(await disconnect(ctx(other.companyId), String(other._id))).toEqual({ concessaoMantida: false })
    expect(urls).toEqual(['https://oauth2.googleapis.com/revoke'])
  })
})
