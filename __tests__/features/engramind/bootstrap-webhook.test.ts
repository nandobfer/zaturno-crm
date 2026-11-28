import { beforeEach, describe, expect, it, vi } from 'vitest'
import { signWebhook } from '@engramind/client/server'

const mocks = vi.hoisted(() => ({ writes: [] as Array<Record<string, string | null>>, publishCompanyEvent: vi.fn(), publishToChannels: vi.fn(), notify: vi.fn(), audit: vi.fn() }))

vi.mock('@/lib/integrations/config', async () => (await import('../../helpers/engramind-env')).configMock)
vi.mock('@/lib/integrations/runtime', () => ({}))
vi.mock('@/features/engramind/server/models', async () => (await import('../../helpers/engramind-env')).modelsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ warn: vi.fn(), response: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publishCompanyEvent, publishToChannels: mocks.publishToChannels, integrationChannel: (id: string) => `private-integration-${id}` }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit, AcaoAuditoria: { CRIAR: 'CRIAR', ATUALIZAR: 'ATUALIZAR', EXECUTAR: 'EXECUTAR', EXCLUIR: 'EXCLUIR' } }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('@/features/sales-agent/services/contact-memory-notify', () => ({ notifyContactMemories: mocks.notify }))
// Nome de exibição do Agente Assistente (ZC-20), lido do uso de IA `assistant`.
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: async () => ({ settings: { displayName: 'Agente Titania' } }) }))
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

import { BOOTSTRAP_BUSY_MESSAGE, runBootstrap } from '@/features/engramind/server/bootstrap'
import { resetEngramindLazyForTests } from '@/features/engramind/server/client'
import { getMemoryContext } from '@/features/engramind/server/memory-context'
import { companyChannel } from '@/features/engramind/constants'
import { handleWebhook } from '@/features/engramind/server/webhook'
import { resetEnsuredChannelsForTests } from '@/features/engramind/server/channels'
import { env, resetEngramindEnv, startEngramindModule } from '../../helpers/engramind-env'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const CA = 'c1c1c1c1c1c1c1c1c1c1c1c1'

beforeEach(async () => {
  vi.clearAllMocks()
  await startEngramindModule({ audit: mocks.audit, trigger: mocks.publishToChannels })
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
    expect([...state.channels.keys()].sort()).toEqual(['zaturno/assistente/global', 'zaturno/empresas/aaaaaaaaaaaaaaaaaaaaaaaa', 'zaturno/empresas/bbbbbbbbbbbbbbbbbbbbbbbb', 'zaturno/garimpeiro/global', 'zaturno/vendedor/global'])
    expect(state.channels.get('zaturno/vendedor/global')!.name).toBe('Agente Atendente · global')
    // ZC-50: rede própria do Agente Garimpeiro (agente, global, prefixo das empresas e token).
    expect(state.agents.has('zaturno/agente-garimpeiro')).toBe(true)
    expect(state.subscriptions.map((sub) => sub.target)).toContain('zaturno/garimpeiro/empresas/*')
    expect(env.values.garimpeiroAgentToken).toMatch(/^eng\.tk_agent/)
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

describe('trava da configuração automática entre instâncias', () => {
  it('com a trava de outra instância válida, desiste sem tocar no Engramind', async () => {
    env.collections.state.rows.push({ _id: 'global', bootstrapLease: { owner: 'outra-instancia', until: new Date(Date.now() + 60_000) } })
    const result = await runBootstrap('user-1')
    expect(result.ok).toBe(false)
    expect(result.steps[0]).toMatchObject({ status: 'warn', message: BOOTSTRAP_BUSY_MESSAGE })
    expect(env.fake.state.requests).toHaveLength(0)
    expect(env.collections.state.rows[0]!.bootstrapLease).toMatchObject({ owner: 'outra-instancia' })
  })

  it('trava vencida é assumida; ao terminar, a trava é solta', async () => {
    env.collections.state.rows.push({ _id: 'global', bootstrapLease: { owner: 'instancia-morta', until: new Date(Date.now() - 1000) } })
    expect((await runBootstrap('user-1')).ok).toBe(true)
    expect(env.collections.state.rows[0]!.bootstrapLease).toBeNull()
  })

  it('token emitido por outra execução depois da leitura: o desta execução é revogado e não sobrescreve o gravado', async () => {
    const issue = env.fake.fetch
    // Simula a outra instância trocando o token entre a leitura e a gravação condicional.
    env.fake.fetch = async (input, init) => {
      const response = await issue(input, init)
      if (String(input).endsWith('/v1/tokens') && init?.method === 'POST') {
        const row = env.collections.state.rows.find((item) => item._id === 'global')!
        row.agentTokenId = 'tk_da_outra_instancia'
      }
      return response
    }
    const result = await runBootstrap('user-1')
    expect(result.steps.find((step) => step.id === 'token')).toMatchObject({ status: 'warn' })
    expect(env.values.agentToken).toBeUndefined()
    // O Agente Assistente (ZC-20) tem token próprio: aqui conta só o do Agente Vendedor.
    const issued = env.fake.state.tokens.filter((token) => token.kind === 'agent' && token.agent === 'zaturno/agente-vendedor')
    expect(issued).toHaveLength(1)
    expect(issued[0]!.status).toBe('revoked')
  })
})

describe('provisionamento sob demanda do token do agente', () => {
  it('sem token do agente, o primeiro turno dispara a configuração e já usa o bloco', async () => {
    resetEngramindLazyForTests({ waitMs: 2_000 })
    env.fake.seedMemory(companyChannel(A), 'Atendemos só o Paraná.')
    const result = await getMemoryContext(A, [companyChannel(A)])
    expect(result.source).toBe('live')
    expect(result.block).toContain('Atendemos só o Paraná.')
    expect(env.values.agentToken).toMatch(/^eng\.tk_agent/)
  })

  it('no máximo uma tentativa a cada 5 min: a segunda chamada não dispara outra configuração', async () => {
    resetEngramindLazyForTests({ waitMs: 2_000 })
    env.values.appToken = 'token-recusado'
    expect((await getMemoryContext(A, [companyChannel(A)])).source).toBe('none')
    expect(await getMemoryContext(A, [companyChannel(A)])).toMatchObject({ source: 'none' })
    expect(env.fake.state.requests.filter((request) => request.path === '/v1/whoami')).toHaveLength(1)
  })

  it('Engramind lento: o turno espera só o prazo e segue sem memórias, sem lançar', async () => {
    resetEngramindLazyForTests({ waitMs: 20 })
    env.fake.state.delayMs = 40
    const started = Date.now()
    await expect(getMemoryContext(A, [companyChannel(A)])).resolves.toMatchObject({ block: '', source: 'none' })
    expect(Date.now() - started).toBeLessThan(1_000)
    // Deixa a configuração em segundo plano terminar antes do próximo teste.
    await new Promise((resolve) => setTimeout(resolve, 2_000))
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

  it('memory.* dos canais do assistente avisa a integração de IA com o escopo (ZC-36)', async () => {
    await handleWebhook(request({ id: 'ev4', type: 'memory.created', channel: 'zaturno/assistente/global' }))
    expect(mocks.publishToChannels).toHaveBeenCalledWith(['private-integration-ai'], 'ai-memories-updated', { escopo: 'assistente-global' })
    await handleWebhook(request({ id: 'ev5', type: 'memory.updated', channel: `zaturno/assistente/empresas/${A}` }))
    expect(mocks.publishToChannels).toHaveBeenCalledWith(['private-integration-ai'], 'ai-memories-updated', { escopo: 'assistente-empresa' })
  })

  it('memory.created recalcula as similares da memória no cache (ZC-36)', async () => {
    env.values.agentToken = env.fake.provisionAgent()
    const m1 = env.fake.seedMemory(`zaturno/empresas/${A}`, 'Primeira memória.')
    const m2 = env.fake.seedMemory(`zaturno/empresas/${A}`, 'Segunda memória.')
    env.fake.state.similar.set(m1, [{ id: m2, channel: `zaturno/empresas/${A}`, score: 0.8 }])
    await handleWebhook(request({ id: 'ev6', type: 'memory.created', channel: `zaturno/empresas/${A}`, memory_ids: [m1] }))
    await vi.waitFor(() => expect(env.collections.related.rows.find((row) => row._id === m1)).toMatchObject({ companyId: A, related: [{ id: m2, score: 0.8 }] }))
  })

  it('o aviso às telas e a resposta não esperam o recálculo das similares (ZC-36)', async () => {
    env.values.agentToken = env.fake.provisionAgent()
    const ids = Array.from({ length: 8 }, (_, index) => env.fake.seedMemory(`zaturno/empresas/${A}`, `Memória em lote ${index}.`))
    env.fake.state.delayMs = 400
    const started = Date.now()
    const res = await handleWebhook(request({ id: 'ev7', type: 'memory.updated', channel: `zaturno/empresas/${A}`, memory_ids: ids }))
    expect(res.status).toBeLessThan(300)
    expect(Date.now() - started).toBeLessThan(400)
    expect(mocks.publishCompanyEvent).toHaveBeenCalledWith({ companyId: A, filialId: null, event: 'sales-agent-memories-updated', payload: {} })
    expect(env.collections.related.rows).toHaveLength(0)
    // Depois, em segundo plano, as similares entram no cache e as telas são avisadas de novo.
    await vi.waitFor(() => expect(env.collections.related.rows).toHaveLength(8), { timeout: 3000 })
    await vi.waitFor(() => expect(mocks.publishCompanyEvent).toHaveBeenCalledTimes(2))
    env.fake.state.delayMs = 0
  })
})

describe('nomes dos canais sem ids (ZC-36)', () => {
  it('canal antigo com o id no nome é renomeado na configuração automática', async () => {
    env.fake.state.channels.set(companyChannel(A), { slug: companyChannel(A), name: `Agente Atendente · ${A}`, description: null, archived_at: null })
    await runBootstrap('system:test')
    expect(env.fake.state.channels.get(companyChannel(A))!.name).toContain('Acme')
    expect(env.fake.state.channels.get(companyChannel(A))!.name).not.toContain(A)
  })
})
