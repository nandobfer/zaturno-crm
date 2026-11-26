import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomBytes } from 'crypto'

const mocks = vi.hoisted(() => ({ loadStoredIntegration: vi.fn() }))

vi.mock('@/lib/integrations/store', () => ({
  loadStoredIntegration: mocks.loadStoredIntegration,
  loadStoredIntegrations: vi.fn(),
  invalidateStoredIntegrations: vi.fn(),
  INTEGRATION_CACHE_TTL_MS: 30_000,
}))

import { encryptSecret } from '@/lib/crypto/secretBox'
import { getIntegration, getIntegrationConfig, getInternalBaseUrl, withBuiltInJobs } from '@/lib/integrations/config'
import { DEFAULT_CRON_JOBS } from '@/lib/integrations/catalog'

const saved = { ...process.env }

beforeEach(() => {
  vi.clearAllMocks()
  process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
  delete process.env.SMTP_HOST
  delete process.env.SMTP_PASS
})

afterEach(() => {
  process.env = { ...saved }
})

const stored = (overrides: Record<string, unknown> = {}) => ({
  integrationId: 'smtp',
  environment: 'externo',
  debugMode: true,
  publicValues: {},
  secretValues: {},
  ...overrides,
})

describe('getIntegrationConfig — precedência banco → .env → default', () => {
  it('sem documento no banco, usa o .env legado', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(null)
    process.env.SMTP_HOST = 'smtp.env'
    process.env.SMTP_PASS = 'token-env'

    const integration = await getIntegration('smtp')
    expect(integration.values.host).toBe('smtp.env')
    expect(integration.values.password).toBe('token-env')
    expect(integration.secretSources.password).toBe('env')
    expect(integration.environment).toBe('interno')
    expect(integration.stored).toBe(false)
  })

  it('o valor do banco vence o .env, e segredos são descriptografados', async () => {
    process.env.SMTP_HOST = 'smtp.env'
    process.env.SMTP_PASS = 'token-env'
    mocks.loadStoredIntegration.mockResolvedValue(
      stored({ publicValues: { host: 'smtp.db' }, secretValues: { password: encryptSecret('token-db') } }),
    )

    const integration = await getIntegration('smtp')
    expect(integration.values.host).toBe('smtp.db')
    expect(integration.values.password).toBe('token-db')
    expect(integration.secretSources.password).toBe('db')
    expect(integration.environment).toBe('externo')
    expect(integration.debugMode).toBe(true)
  })

  it('segredo limpo explicitamente (null) NÃO volta a usar o .env', async () => {
    process.env.SMTP_PASS = 'token-env'
    mocks.loadStoredIntegration.mockResolvedValue(stored({ secretValues: { password: null } }))

    const integration = await getIntegration('smtp')
    expect(integration.values.password).toBeUndefined()
    expect(integration.secretSources.password).toBe('none')
  })

  it('segredo ilegível (chave trocada) é sinalizado e cai no .env', async () => {
    const box = encryptSecret('token-db')
    process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
    process.env.SMTP_PASS = 'token-env'
    mocks.loadStoredIntegration.mockResolvedValue(stored({ secretValues: { password: box } }))

    const integration = await getIntegration('smtp')
    expect(integration.values.password).toBe('token-env')
    expect(integration.secretErrors).toEqual(['password'])
  })

  it('aplica defaults do código para valores antes fixos (timeout, expiração, jobs)', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(null)
    expect((await getIntegrationConfig('storage_s3')).signedUrlExpiresSeconds).toBe(3600)
    expect((await getIntegrationConfig('pusher')).cluster).toBe('sa1')
    expect((await getIntegrationConfig('crons')).jobs).toEqual(DEFAULT_CRON_JOBS)
  })

  it('API do CRM não tem campos nem segredos (documentação gerenciada)', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(null)
    const integration = await getIntegration('crm_api')
    expect(integration.values).toEqual({})
    expect(integration.secretSources).toEqual({})
    expect(integration.swaggerUrl).toMatch(/\/api\/openapi\.json$/)
  })

  it('converte números vindos do .env', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(null)
    process.env.SMTP_PORT = '25'
    expect((await getIntegrationConfig('smtp')).port).toBe(25)
  })

  it('banco indisponível não derruba a integração: usa o .env', async () => {
    mocks.loadStoredIntegration.mockRejectedValue(new Error('mongo down'))
    process.env.SMTP_HOST = 'smtp.env'
    expect((await getIntegrationConfig('smtp')).host).toBe('smtp.env')
  })

  it('a versão muda quando um valor efetivo muda', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(stored({ publicValues: { host: 'https://a' } }))
    const a = await getIntegration('smtp')
    mocks.loadStoredIntegration.mockResolvedValue(stored({ publicValues: { host: 'https://b' } }))
    const b = await getIntegration('smtp')
    expect(a.version).not.toBe(b.version)
  })

  it('URL interna padrão usa 127.0.0.1 na porta do processo', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(null)
    process.env.PORT = '3868'
    expect(await getInternalBaseUrl()).toBe('http://127.0.0.1:3868')
  })
})

describe('chaveiro dos provedores de IA (campos keyRing)', () => {
  const keyRing = (overrides: Record<string, unknown> = {}) => ({
    integrationId: 'ai_openai',
    environment: 'externo',
    debugMode: false,
    publicValues: {},
    secretValues: {},
    ...overrides,
  })
  const key = (id: string, secret: string, at = new Date()) => ({ id, name: id, secret: encryptSecret(secret), createdAt: at, updatedAt: at })

  it('usa a chave EM USO do chaveiro e informa os ids em uso', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(keyRing({ apiKeys: [key('key_aaaaaaaaaaaaaaaaaa', 'sk-a'), key('key_bbbbbbbbbbbbbbbbbb', 'sk-b')], selectedApiKeyIds: ['key_bbbbbbbbbbbbbbbbbb'] }))
    const resolved = await getIntegration('ai_openai')
    expect(resolved.values.apiKey).toBe('sk-b')
    expect(resolved.secretSources.apiKey).toBe('db')
    expect(resolved.selectedApiKeyIds).toEqual(['key_bbbbbbbbbbbbbbbbbb'])
  })

  it('várias em uso: o valor é o da primeira cadastrada que decifra; ids removidos ficam de fora', async () => {
    const old = key('key_bbbbbbbbbbbbbbbbbb', 'sk-b', new Date('2026-01-01'))
    const recent = key('key_aaaaaaaaaaaaaaaaaa', 'sk-a', new Date('2026-02-01'))
    mocks.loadStoredIntegration.mockResolvedValue(keyRing({ apiKeys: [recent, old], selectedApiKeyIds: ['key_aaaaaaaaaaaaaaaaaa', 'key_bbbbbbbbbbbbbbbbbb', 'key_cccccccccccccccccc'] }))
    const resolved = await getIntegration('ai_openai')
    expect(resolved.values.apiKey).toBe('sk-b')
    expect(resolved.selectedApiKeyIds).toEqual(['key_bbbbbbbbbbbbbbbbbb', 'key_aaaaaaaaaaaaaaaaaa'])
  })

  it('o activeApiKeyId antigo não é reserva: sem selectedApiKeyIds, nenhuma chave está em uso', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(keyRing({ apiKeys: [key('key_aaaaaaaaaaaaaaaaaa', 'sk-a')], activeApiKeyId: 'key_aaaaaaaaaaaaaaaaaa' }))
    const resolved = await getIntegration('ai_openai')
    expect(resolved.values.apiKey).toBeUndefined()
    expect(resolved.selectedApiKeyIds).toEqual([])
  })

  it('o segredo legado (secretValues.apiKey) é ignorado quando há chaveiro', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(keyRing({ secretValues: { apiKey: encryptSecret('sk-legado') }, apiKeys: [key('key_aaaaaaaaaaaaaaaaaa', 'sk-a')], selectedApiKeyIds: ['key_aaaaaaaaaaaaaaaaaa'] }))
    expect((await getIntegration('ai_openai')).values.apiKey).toBe('sk-a')
  })

  it('chaveiro vazio cai no .env legado (sem id de chave)', async () => {
    process.env.OPENAI_API_KEY = 'sk-env'
    mocks.loadStoredIntegration.mockResolvedValue(keyRing())
    const resolved = await getIntegration('ai_openai')
    expect(resolved.values.apiKey).toBe('sk-env')
    expect(resolved.secretSources.apiKey).toBe('env')
    expect(resolved.selectedApiKeyIds).toEqual([])
  })

  it('com chaves cadastradas mas nenhuma em uso, o provedor fica sem chave (o .env não substitui)', async () => {
    process.env.OPENAI_API_KEY = 'sk-env'
    mocks.loadStoredIntegration.mockResolvedValue(keyRing({ apiKeys: [key('key_aaaaaaaaaaaaaaaaaa', 'sk-a')], selectedApiKeyIds: [] }))
    const resolved = await getIntegration('ai_openai')
    expect(resolved.values.apiKey).toBeUndefined()
    expect(resolved.secretSources.apiKey).toBe('none')
  })

  it('chave em uso ilegível fica como erro de segredo, sem valor', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(keyRing({ apiKeys: [{ ...key('key_aaaaaaaaaaaaaaaaaa', 'x'), secret: { iv: 'a', tag: 'b', data: 'c', v: 1 } }], selectedApiKeyIds: ['key_aaaaaaaaaaaaaaaaaa'] }))
    const resolved = await getIntegration('ai_openai')
    expect(resolved.values.apiKey).toBeUndefined()
    expect(resolved.secretErrors).toContain('apiKey')
  })

  it('mudar as chaves em uso muda a versão (caches por versão se refazem), mesmo com o mesmo primeiro segredo', async () => {
    const keys = [key('key_aaaaaaaaaaaaaaaaaa', 'sk-a', new Date('2026-01-01')), key('key_bbbbbbbbbbbbbbbbbb', 'sk-b', new Date('2026-02-01'))]
    mocks.loadStoredIntegration.mockResolvedValue(keyRing({ apiKeys: keys, selectedApiKeyIds: ['key_aaaaaaaaaaaaaaaaaa'] }))
    const first = (await getIntegration('ai_openai')).version
    mocks.loadStoredIntegration.mockResolvedValue(keyRing({ apiKeys: keys, selectedApiKeyIds: ['key_aaaaaaaaaaaaaaaaaa', 'key_bbbbbbbbbbbbbbbbbb'] }))
    expect((await getIntegration('ai_openai')).version).not.toBe(first)
  })
})

describe('withBuiltInJobs', () => {
  it('completa as rotinas internas que faltam e tira as internas salvas que o código não tem mais', () => {
    const http = { id: 'minha-rotina', label: 'Minha rotina', kind: 'http' as const, path: '/api/routines/x', schedule: { type: 'daily' as const, time: '08:00' }, enabled: true }
    const removed = { id: 'whatsapp-selection-sync', label: 'Rotina removida', kind: 'internal' as const, schedule: { type: 'interval' as const, minutes: 5 }, enabled: true }
    const jobs = withBuiltInJobs([http, removed, DEFAULT_CRON_JOBS[0]!])
    expect(jobs.some((job) => job.id === 'whatsapp-selection-sync')).toBe(false)
    expect(jobs.some((job) => job.id === 'minha-rotina')).toBe(true)
    expect(DEFAULT_CRON_JOBS.every((job) => jobs.some((item) => item.id === job.id))).toBe(true)
  })
})
