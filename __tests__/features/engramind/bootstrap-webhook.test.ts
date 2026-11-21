import { beforeEach, describe, expect, it, vi } from 'vitest'
import { signWebhook } from '@engramind/client/server'

const mocks = vi.hoisted(() => ({ writes: [] as Array<Record<string, string | null>>, publishCompanyEvent: vi.fn(), publishToChannels: vi.fn(), notify: vi.fn(), audit: vi.fn() }))

vi.mock('@/lib/integrations/config', async () => (await import('../../helpers/engramind-env')).configMock)
vi.mock('@/features/engramind/server/models', async () => (await import('../../helpers/engramind-env')).modelsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ warn: vi.fn(), response: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publishCompanyEvent, publishToChannels: mocks.publishToChannels, integrationChannel: (id: string) => `private-integration-${id}` }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit, AcaoAuditoria: { CRIAR: 'CRIAR', ATUALIZAR: 'ATUALIZAR', EXECUTAR: 'EXECUTAR', EXCLUIR: 'EXCLUIR' } }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('@/features/sales-agent/services/contact-memory-notify', () => ({ notifyContactMemories: mocks.notify }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: () => ({ select: () => ({ lean: async () => [{ _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', nome: 'Acme' }, { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', nome: 'Beta' }] }) }) } }))
// A gravação cifrada dos segredos vai direto à integração do Engramind em memória.
vi.mock('@/features/engramind/server/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/engramind/server/client')>()
  const { env } = await import('../../helpers/engramind-env')
  return {
    ...original,
    writeEngramindSecrets: async (values: Record<string, string | null>) => {
      mocks.writes.push(values)
      for (const [key, value] of Object.entries(values)) env.values[key] = value ?? undefined
    },
  }
})

import { runBootstrap } from '@/features/engramind/server/bootstrap'
import { handleWebhook } from '@/features/engramind/server/webhook'
import { resetEnsuredChannelsForTests } from '@/features/engramind/server/channels'
import { env, resetEngramindEnv } from '../../helpers/engramind-env'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const CA = 'c1c1c1c1c1c1c1c1c1c1c1c1'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.writes = []
  resetEngramindEnv({ agent: false })
  resetEnsuredChannelsForTests()
  env.values.publicAppUrl = 'https://crm.exemplo.com'
})

describe('configuração automática', () => {
  it('cria agente, canal global, prefixo, canais das empresas, token e webhook', async () => {
    const result = await runBootstrap('user-1')
    expect(result.ok).toBe(true)
    const { state } = env.fake
    expect(state.agents.has('zaturno/agente-vendedor')).toBe(true)
    expect([...state.channels.keys()].sort()).toEqual(['zaturno/empresas/aaaaaaaaaaaaaaaaaaaaaaaa', 'zaturno/empresas/bbbbbbbbbbbbbbbbbbbbbbbb', 'zaturno/vendedor/global'])
    expect(state.channels.get('zaturno/vendedor/global')!.name).toBe('Agente Vendedor · global')
    expect(state.subscriptions.map((sub) => sub.target)).toContain('zaturno/empresas/*')
    expect(env.values.agentToken).toMatch(/^eng\.tk_agent/)
    expect(state.webhook?.url).toBe('https://crm.exemplo.com/api/engramind/webhook')
    expect(env.values.webhookSecret?.length).toBeGreaterThanOrEqual(32)
    // Nenhum segredo vai para a auditoria.
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain(env.values.agentToken!)
  })

  it('repetir não cria nada novo (idempotente)', async () => {
    await runBootstrap('user-1')
    const before = { subs: env.fake.state.subscriptions.length, tokens: env.fake.state.tokens.length, writes: mocks.writes.length }
    resetEnsuredChannelsForTests()
    const again = await runBootstrap('user-1')
    expect(again.ok).toBe(true)
    expect(env.fake.state.subscriptions.length).toBe(before.subs)
    expect(env.fake.state.tokens.length).toBe(before.tokens)
    expect(mocks.writes.length).toBe(before.writes)
    expect(again.steps.find((step) => step.id === 'webhook')?.status).toBe('skipped')
  })

  it('token que não é de app para no primeiro passo', async () => {
    const agentSecret = env.fake.provisionAgent()
    env.values.appToken = agentSecret
    const result = await runBootstrap('user-1')
    expect(result.ok).toBe(false)
    expect(result.steps[0]).toMatchObject({ id: 'whoami', status: 'error' })
    expect(env.fake.state.agents.size).toBe(0)
  })

  it('sem configuração: erro acionável sem chamar o Engramind', async () => {
    env.values = {}
    const result = await runBootstrap('user-1')
    expect(result.steps[0]!.message).toContain('Configure a URL base')
    expect(env.fake.state.requests).toHaveLength(0)
  })
})

describe('webhook', () => {
  const SECRET = 'segredo-do-webhook-com-mais-de-32-caracteres'
  const request = (event: Record<string, unknown>, secret = SECRET) => {
    const body = JSON.stringify(event)
    const t = Math.floor(Date.now() / 1000)
    return new Request('https://crm.exemplo.com/api/engramind/webhook', { method: 'POST', headers: { 'Engramind-Signature': `t=${t},v1=${signWebhook(secret, t, body)}`, 'Content-Type': 'application/json' }, body })
  }

  beforeEach(() => {
    env.values.webhookSecret = SECRET
  })

  it('assinatura inválida → 401', async () => {
    const res = await handleWebhook(request({ id: 'ev1', type: 'memory.created', channel: `zaturno/empresas/${A}` }, 'outro-segredo-com-mais-de-trinta-e-dois'))
    expect(res.status).toBe(401)
    expect(mocks.publishCompanyEvent).not.toHaveBeenCalled()
  })

  it('memory.* marca o cache sujo e avisa a tela certa (empresa, global, contato); repetido é descartado', async () => {
    env.collections.cache.rows.push({ _id: 'k1', channels: [`zaturno/empresas/${A}`], dirty: false })
    expect((await handleWebhook(request({ id: 'ev1', type: 'memory.updated', channel: `zaturno/empresas/${A}` }))).status).toBeLessThan(300)
    expect(env.collections.cache.rows[0]!.dirty).toBe(true)
    expect(mocks.publishCompanyEvent).toHaveBeenCalledWith({ companyId: A, filialId: null, event: 'sales-agent-memories-updated', payload: {} })

    await handleWebhook(request({ id: 'ev2', type: 'memory.created', channel: 'zaturno/vendedor/global' }))
    expect(mocks.publishToChannels).toHaveBeenCalledWith(['private-integration-ai'], 'ai-memories-updated', { escopo: 'global' })

    await handleWebhook(request({ id: 'ev3', type: 'memory.archived', channel: `zaturno/empresas/${A}/contatos/${CA}` }))
    expect(mocks.notify).toHaveBeenCalledWith(A, CA)

    mocks.publishCompanyEvent.mockClear()
    await handleWebhook(request({ id: 'ev1', type: 'memory.updated', channel: `zaturno/empresas/${A}` }))
    expect(mocks.publishCompanyEvent).not.toHaveBeenCalled()
  })
})
