import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomBytes } from 'crypto'

// A fachada lê pela central (`@nandobfer/integracoes`); aqui a central roda em memória (`createTestRuntime`).
vi.mock('@/lib/integrations/runtime', async () => {
  const { getIntegration } = await import('@nandobfer/integracoes/server')
  return { integrations: { getIntegration } }
})

import type { IntegrationDefinition } from '@nandobfer/integracoes'
import { createTestRuntime, type TestRuntime } from '@nandobfer/integracoes/testing'
import { encryptSecret, secretBox } from '@/lib/crypto/secretBox'
import { getIntegration, getIntegrationConfig, getInternalBaseUrl } from '@/lib/integrations/config'
import { DEFAULT_CRON_JOBS, INTEGRATIONS } from '@/lib/integrations/catalog'

/**
 * ZC-71: a configuração das integrações passou para a central da biblioteca. Mesma coleção, mesma cifra e a mesma
 * precedência de antes — um documento gravado pelo código antigo (com `environment`/`debugMode` e o segredo cifrado
 * pelo cofre do CRM) é lido igual, sem migração.
 */

const saved = { ...process.env }
let runtime: TestRuntime

function start(configs: Record<string, Record<string, unknown>> = {}, env: Record<string, string> = {}) {
  runtime = createTestRuntime({ integrations: INTEGRATIONS as unknown as IntegrationDefinition[], configs, env, overrides: { secretBox } })
  return runtime
}

beforeEach(() => {
  process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
})

afterEach(() => {
  process.env = { ...saved }
})

/** Documento no formato do código antigo (antes da ZC-71). */
const legacy = (integrationId: string, overrides: Record<string, unknown> = {}) => ({
  integrationId,
  environment: 'interno',
  debugMode: true,
  publicValues: {},
  secretValues: {},
  ...overrides,
})

describe('getIntegrationConfig — precedência banco → .env → padrão (central da lib)', () => {
  it('sem documento no banco, usa o .env legado', async () => {
    start({}, { SMTP_HOST: 'smtp.env', SMTP_PASS: 'token-env' })
    const integration = await getIntegration('smtp')
    expect(integration.values.host).toBe('smtp.env')
    expect(integration.values.password).toBe('token-env')
    expect(integration.secretSources.password).toBe('env')
    expect(integration.stored).toBe(false)
  })

  it('não-regressão: documento antigo com segredo cifrado pelo cofre do CRM é lido igual; ambiente e debug antigos são ignorados', async () => {
    start({ smtp: legacy('smtp', { publicValues: { host: 'smtp.db' }, secretValues: { password: encryptSecret('token-db') } }) }, { SMTP_HOST: 'smtp.env', SMTP_PASS: 'token-env' })
    const integration = await getIntegration('smtp')
    expect(integration.values.host).toBe('smtp.db')
    expect(integration.values.password).toBe('token-db')
    expect(integration.secretSources.password).toBe('db')
    expect(integration).not.toHaveProperty('environment')
    expect(integration).not.toHaveProperty('debugMode')
  })

  // Valores fixos gerados com o `secretBox.ts` anterior à ZC-71 (AES-256-GCM, chave em base64, hex ou frase derivada por
  // SHA-256): se a biblioteca mudar o formato ou a derivação da chave, os segredos já gravados deixariam de abrir.
  const LEGACY_BLOBS = [
    { format: 'base64 de 32 bytes', key: 'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=', blob: { v: 1 as const, iv: 'AAECAwQFBgcICQoL', tag: 'L0HlAo69PA5tE+5yZbpVJw==', ct: 'bO6CFXMkvjsWxIT4jXUNlJVZxQ==' } },
    { format: 'hex de 64 caracteres', key: 'ab'.repeat(32), blob: { v: 1 as const, iv: 'DA0ODxAREhMUFRYX', tag: 'jSH9CKm+DZ/Zt57deuZOoQ==', ct: 'jrW0xIzgu2rK+NZjKYURjwyETQ==' } },
    { format: 'frase derivada', key: 'frase secreta do crm', blob: { v: 1 as const, iv: 'GBkaGxwdHh8gISIj', tag: '5Rgy7qg3+vXg56pnsb9dDw==', ct: '1AFZrXgt9C8OA/6E9wqNGmd1LA==' } },
  ]

  for (const { format, key, blob } of LEGACY_BLOBS) {
    it(`não-regressão: segredo gravado pelo cofre antigo (chave em ${format}) continua legível`, async () => {
      process.env.INTEGRATIONS_ENCRYPTION_KEY = key
      expect(secretBox.decrypt(blob)).toBe('token-gravado-antes')
      start({ smtp: legacy('smtp', { secretValues: { password: blob } }) }, { SMTP_PASS: 'token-env' })
      const integration = await getIntegration('smtp')
      expect(integration.values.password).toBe('token-gravado-antes')
      expect(integration.secretSources.password).toBe('db')
    })
  }

  it('segredo limpo explicitamente (null) NÃO volta a usar o .env', async () => {
    start({ smtp: legacy('smtp', { secretValues: { password: null } }) }, { SMTP_PASS: 'token-env' })
    const integration = await getIntegration('smtp')
    expect(integration.values.password).toBeUndefined()
    expect(integration.secretSources.password).toBe('none')
  })

  it('segredo ilegível (chave trocada) é sinalizado e cai no .env', async () => {
    const box = encryptSecret('token-db')
    process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
    start({ smtp: legacy('smtp', { secretValues: { password: box } }) }, { SMTP_PASS: 'token-env' })
    const integration = await getIntegration('smtp')
    expect(integration.values.password).toBe('token-env')
    expect(integration.secretErrors).toEqual(['password'])
  })

  it('aplica os padrões do código (expiração, cluster, rotinas)', async () => {
    start()
    expect((await getIntegrationConfig('storage_s3')).signedUrlExpiresSeconds).toBe(3600)
    expect((await getIntegrationConfig('pusher')).cluster).toBe('sa1')
    expect((await getIntegrationConfig('crons')).jobs).toEqual(DEFAULT_CRON_JOBS)
  })

  it('converte números vindos do .env', async () => {
    start({}, { SMTP_PORT: '25' })
    expect((await getIntegrationConfig('smtp')).port).toBe(25)
  })

  it('a versão muda quando um valor efetivo muda', async () => {
    start({ smtp: legacy('smtp', { publicValues: { host: 'https://a' } }) })
    const a = await getIntegration('smtp')
    runtime.setConfigs({ smtp: legacy('smtp', { publicValues: { host: 'https://b' } }) })
    const b = await getIntegration('smtp')
    expect(a.version).not.toBe(b.version)
  })

  it('URL interna padrão usa 127.0.0.1 na porta do processo', async () => {
    start()
    process.env.PORT = '3868'
    expect(await getInternalBaseUrl()).toBe('http://127.0.0.1:3868')
  })
})

describe('chaveiro dos provedores de IA em rodízio (keyRingRotation)', () => {
  const key = (id: string, secret: string, at = new Date()) => ({ id, name: id, secret: encryptSecret(secret), createdAt: at, updatedAt: at })

  it('usa a chave EM USO do chaveiro', async () => {
    start({ ai_openai: legacy('ai_openai', { apiKeys: [key('key_a', 'sk-a'), key('key_b', 'sk-b')], selectedApiKeyIds: ['key_b'] }) })
    const resolved = await getIntegration('ai_openai')
    expect(resolved.values.apiKey).toBe('sk-b')
    expect(resolved.secretSources.apiKey).toBe('db')
  })

  it('várias em uso: o valor é o da primeira cadastrada que decifra; ids removidos ficam de fora', async () => {
    start({ ai_openai: legacy('ai_openai', { apiKeys: [key('key_a', 'sk-a', new Date('2026-02-01')), key('key_b', 'sk-b', new Date('2026-01-01'))], selectedApiKeyIds: ['key_a', 'key_b', 'key_c'] }) })
    expect((await getIntegration('ai_openai')).values.apiKey).toBe('sk-b')
  })

  it('o activeApiKeyId antigo não é reserva: sem selectedApiKeyIds, nenhuma chave está em uso', async () => {
    start({ ai_openai: legacy('ai_openai', { apiKeys: [key('key_a', 'sk-a')], activeApiKeyId: 'key_a' }) })
    expect((await getIntegration('ai_openai')).values.apiKey).toBeUndefined()
  })

  it('chaveiro vazio cai no .env legado', async () => {
    start({ ai_openai: legacy('ai_openai') }, { OPENAI_API_KEY: 'sk-env' })
    const resolved = await getIntegration('ai_openai')
    expect(resolved.values.apiKey).toBe('sk-env')
    expect(resolved.secretSources.apiKey).toBe('env')
  })

  it('com chaves cadastradas mas nenhuma em uso, o provedor fica sem chave (o .env não substitui)', async () => {
    start({ ai_openai: legacy('ai_openai', { apiKeys: [key('key_a', 'sk-a')], selectedApiKeyIds: [] }) }, { OPENAI_API_KEY: 'sk-env' })
    const resolved = await getIntegration('ai_openai')
    expect(resolved.values.apiKey).toBeUndefined()
    expect(resolved.secretSources.apiKey).toBe('none')
  })

  it('chave em uso ilegível fica como erro de segredo, sem valor', async () => {
    start({ ai_openai: legacy('ai_openai', { apiKeys: [{ ...key('key_a', 'x'), secret: { iv: 'a', tag: 'b', ct: 'c', v: 1 } }], selectedApiKeyIds: ['key_a'] }) })
    const resolved = await getIntegration('ai_openai')
    expect(resolved.values.apiKey).toBeUndefined()
    expect(resolved.secretErrors).toContain('apiKey')
  })

  it('mudar as chaves em uso muda a versão, mesmo com o mesmo primeiro segredo', async () => {
    const keys = [key('key_a', 'sk-a', new Date('2026-01-01')), key('key_b', 'sk-b', new Date('2026-02-01'))]
    start({ ai_openai: legacy('ai_openai', { apiKeys: keys, selectedApiKeyIds: ['key_a'] }) })
    const first = (await getIntegration('ai_openai')).version
    runtime.setConfigs({ ai_openai: legacy('ai_openai', { apiKeys: keys, selectedApiKeyIds: ['key_a', 'key_b'] }) })
    expect((await getIntegration('ai_openai')).version).not.toBe(first)
  })
})
