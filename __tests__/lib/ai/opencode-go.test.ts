import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  createOpenAI: vi.fn(),
  createAnthropic: vi.fn(),
  createGoogle: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/debug', () => ({
  integrationDebug: () => ({ request: vi.fn(), response: vi.fn(), error: vi.fn() }),
  debugFetch: (_debug: unknown, _label: string, url: string, init: RequestInit) => mocks.fetch(url, init),
  sdkDebugFetch: (_debug: unknown, _label: string, setHeaders?: (headers: Headers) => void) => async (input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    setHeaders?.(headers)
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    return mocks.fetch(url, { ...init, headers })
  },
}))
vi.mock('@ai-sdk/openai', () => ({ createOpenAI: mocks.createOpenAI }))
vi.mock('@ai-sdk/anthropic', () => ({ createAnthropic: mocks.createAnthropic }))
vi.mock('@ai-sdk/google', () => ({ createGoogleGenerativeAI: mocks.createGoogle }))

import { OPENCODE_GO_API_BASES, OPENCODE_GO_BASE_URL, opencodeGoRoute, opencodeGoStatusMessage, toOpencodeGoModels } from '@/lib/ai/opencode-go-models'
import { clearOpencodeGoCatalogCache, createOpencodeGoModel, listOpencodeGoModels, OPENCODE_GO_PROBE_MODEL, verifyOpencodeGoKey } from '@/lib/ai/opencode-go'
import { AiProviderError } from '@/lib/ai/errors'
import { mockAiKeyRing } from '../../helpers/ai-key-ring'

const status = (code: number, body: unknown = {}) => new Response(JSON.stringify(body), { status: code, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  vi.clearAllMocks()
  clearOpencodeGoCatalogCache()
  mockAiKeyRing('ai_opencode_go', [{ id: 'key_aaaaaaaaaaaaaaaaaa', name: 'Principal', secret: 'oc_sk_teste' }])
  const chat = vi.fn((id: string) => ({ api: 'chat', id }))
  const responses = vi.fn((id: string) => ({ api: 'responses', id }))
  mocks.createOpenAI.mockImplementation((options: unknown) => Object.assign(vi.fn(), { chat, responses, options }))
  mocks.createAnthropic.mockImplementation((options: unknown) => (id: string) => ({ api: 'messages', id, options }))
  mocks.createGoogle.mockImplementation((options: unknown) => (id: string) => ({ api: 'generate-content', id, options }))
})

describe('opencodeGoRoute', () => {
  it('escolhe a API pela ordem de preferência entre as que o modelo declara', () => {
    expect(opencodeGoRoute({ id: 'm', api: { messages: {}, responses: {} } }).api).toBe('responses')
    expect(opencodeGoRoute({ id: 'm', api: { 'generate-content': {} } })).toEqual({ api: 'generate-content', baseURL: OPENCODE_GO_API_BASES['generate-content'] })
    expect(opencodeGoRoute(undefined)).toEqual({ api: 'chat-completions', baseURL: OPENCODE_GO_API_BASES['chat-completions'] })
  })

  it('usa a base declarada só dentro do gateway; outro host cai na base padrão (a chave não sai do Go)', () => {
    expect(opencodeGoRoute({ id: 'm', api: { messages: { base_url: `${OPENCODE_GO_BASE_URL}/anthropic/v2/` } } }).baseURL).toBe(`${OPENCODE_GO_BASE_URL}/anthropic/v2`)
    for (const base of ['https://evil.example/v1', 'https://opencode.ai/inference/go@evil.example/v1', 'https://opencode.ai/inference/gox/v1']) {
      expect(opencodeGoRoute({ id: 'm', api: { messages: { base_url: base } } }).baseURL).toBe(OPENCODE_GO_API_BASES.messages)
    }
  })
})

describe('toOpencodeGoModels', () => {
  it('só modelos de chat numa API suportada; esforços válidos sem repetição; ordenados', () => {
    const models = toOpencodeGoModels([
      { id: 'z-chat', type: 'chat', capabilities: { reasoning: { supported: true, effort: ['low', 'high', 'high', 'turbo'] } }, canonical_id: 'moonshot/kimi', limit: { context: 128000 } },
      { id: 'embed', type: 'embedding' },
      { id: 'other-api', api: { realtime: {} } },
      { id: 'a-chat', name: 'A', capabilities: { reasoning: { supported: false, effort: ['high'] } } },
    ])
    expect(models).toEqual([
      { id: 'a-chat', name: 'A', variants: [], group: null, contextWindow: null },
      { id: 'z-chat', name: 'z-chat', variants: ['low', 'high'], group: 'moonshot', contextWindow: 128000 },
    ])
  })
})

describe('opencodeGoStatusMessage', () => {
  it('mensagens acionáveis para 401, 403 (pago e gratuito) e 429; demais sem mensagem própria', () => {
    expect(opencodeGoStatusMessage(401)).toContain('recusou a chave')
    expect(opencodeGoStatusMessage(403, 'kimi-free')).toContain('modelo gratuito kimi-free')
    expect(opencodeGoStatusMessage(403, 'kimi')).toContain('negou acesso')
    expect(opencodeGoStatusMessage(429)).toContain('Limite do plano')
    expect(opencodeGoStatusMessage(500)).toBeNull()
  })
})

describe('verifyOpencodeGoKey', () => {
  it('sonda com modelo inexistente: 400 = chave aceita', async () => {
    mocks.fetch.mockResolvedValue(status(400))
    await expect(verifyOpencodeGoKey()).resolves.toBeUndefined()
    const [url, init] = mocks.fetch.mock.calls[0]!
    expect(url).toBe(`${OPENCODE_GO_BASE_URL}/openai/v1/chat/completions`)
    expect(JSON.parse(init.body).model).toBe(OPENCODE_GO_PROBE_MODEL)
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer oc_sk_teste')
  })

  it('401 lança a chave recusada; 5xx lança; falha de rede vira erro do provedor', async () => {
    mocks.fetch.mockResolvedValueOnce(status(401))
    await expect(verifyOpencodeGoKey()).rejects.toThrow('recusou a chave')
    mocks.fetch.mockResolvedValueOnce(status(503))
    await expect(verifyOpencodeGoKey()).rejects.toThrow('HTTP 503')
    mocks.fetch.mockRejectedValueOnce(new Error('ECONNRESET'))
    const error = await verifyOpencodeGoKey().catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(AiProviderError)
    expect((error as Error).message).toBe('Não foi possível conectar ao OpenCode Go: ECONNRESET')
  })
})

describe('createOpencodeGoModel', () => {
  it('chama o modelo pela API do catálogo, com a base do gateway e o id da chave em uso', async () => {
    mocks.fetch.mockResolvedValue(status(200, { data: [{ id: 'claude-go', api: { messages: {} } }] }))
    const { model, currentKeyId } = await createOpencodeGoModel('claude-go')
    expect(model).toMatchObject({ api: 'messages', id: 'claude-go', options: { apiKey: 'oc_sk_teste', baseURL: OPENCODE_GO_API_BASES.messages } })
    expect(currentKeyId()).toBe('key_aaaaaaaaaaaaaaaaaa')
  })

  it('duas chaves em uso: a recusada passa para a próxima com o Bearer dela, e o consumo vai para a que respondeu', async () => {
    mockAiKeyRing('ai_opencode_go', [
      { id: 'key_aaaaaaaaaaaaaaaaaa', name: 'Principal', secret: 'oc_sk_a' },
      { id: 'key_bbbbbbbbbbbbbbbbbb', name: 'Reserva', secret: 'oc_sk_b' },
    ])
    mocks.fetch.mockImplementation(async (url: string, init: RequestInit) => {
      if (url.endsWith('/models')) return status(200, { data: [{ id: 'claude-go', api: { messages: {} } }] })
      return new Headers(init.headers).get('Authorization') === 'Bearer oc_sk_a' ? status(401) : status(200)
    })
    const { model, currentKeyId } = await createOpencodeGoModel('claude-go')
    const options = (model as unknown as { options: { fetch: typeof fetch; apiKey: string } }).options
    const response = await options.fetch('https://go/messages', { method: 'POST', headers: { 'x-api-key': options.apiKey }, body: '{}' })
    expect(response.status).toBe(200)
    const sent = mocks.fetch.mock.calls.filter(([url]) => !String(url).endsWith('/models')).map(([, init]) => new Headers((init as RequestInit).headers))
    expect(sent.map((headers) => headers.get('Authorization'))).toEqual(['Bearer oc_sk_a', 'Bearer oc_sk_b'])
    expect(sent[1]!.get('x-api-key')).toBe('oc_sk_b')
    expect(sent[1]!.get('User-Agent')).toBeTruthy()
    expect(currentKeyId()).toBe('key_bbbbbbbbbbbbbbbbbb')
  })

  describe('ZC-63: custo informado nas respostas (medidor)', () => {
    const goUsage = { prompt_tokens: 10, completion_tokens: 2, cost: 0.003, opencode: { billing_source: 'subscription', allowance: 0.004, list_cost: 0.009 } }
    const expected = { costUsd: 0.007, billing: { source: 'subscription', allowanceUsd: 0.004, listCostUsd: 0.009 } }
    const call = async (body: string, contentType: string) => {
      mocks.fetch.mockImplementation(async (url: string) => (url.endsWith('/models') ? status(200, { data: [{ id: 'claude-go', api: { messages: {} } }] }) : new Response(body, { status: 200, headers: { 'Content-Type': contentType } })))
      const created = await createOpencodeGoModel('claude-go')
      const options = (created.model as unknown as { options: { fetch: typeof fetch } }).options
      const response = await options.fetch('https://go/messages', { method: 'POST', body: '{}' })
      return { created, text: await response.text(), response }
    }

    it('SSE: o corpo chega inalterado à SDK e o medidor devolve o custo (e zera ao ler)', async () => {
      const body = `data: ${JSON.stringify({ choices: [{ delta: { content: 'Oi' } }] })}\n\ndata: ${JSON.stringify({ choices: [], usage: goUsage })}\n\ndata: [DONE]\n\n`
      const { created, text, response } = await call(body, 'text/event-stream')
      expect(text).toBe(body)
      expect(response.headers.get('Content-Type')).toBe('text/event-stream')
      expect(created.meter.take()).toEqual(expected)
      expect(created.meter.take()).toBeNull()
    })

    it('JSON: corpo inalterado e custo lido; duas respostas na mesma geração somam', async () => {
      const body = JSON.stringify({ choices: [{ message: { content: 'Oi' } }], usage: goUsage })
      const { created, text } = await call(body, 'application/json')
      expect(text).toBe(body)
      const options = (created.model as unknown as { options: { fetch: typeof fetch } }).options
      await (await options.fetch('https://go/messages', { method: 'POST', body: '{}' })).text()
      expect(created.meter.take()).toEqual({ costUsd: 0.014, billing: { source: 'subscription', allowanceUsd: 0.008, listCostUsd: 0.018 } })
    })

    it('resposta sem o bloco do Go: sem custo (null, nunca zero)', async () => {
      const { created } = await call(JSON.stringify({ choices: [], usage: { prompt_tokens: 1 } }), 'application/json')
      expect(created.meter.take()).toBeNull()
    })

    it('prepareLanguageModel expõe readBilling() lendo o mesmo medidor na hora de registrar', async () => {
      const { prepareLanguageModel } = await import('@/lib/ai/provider-clients')
      const body = JSON.stringify({ choices: [{ message: { content: 'Oi' } }], usage: goUsage })
      mocks.fetch.mockImplementation(async (url: string) => (url.endsWith('/models') ? status(200, { data: [{ id: 'claude-go', api: { messages: {} } }] }) : new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } })))
      const prepared = await prepareLanguageModel('opencode-go', 'claude-go', null)
      expect(prepared.readBilling?.()).toBeNull()
      const options = (prepared.model as unknown as { options: { fetch: typeof fetch } }).options
      await (await options.fetch('https://go/messages', { method: 'POST', body: '{}' })).text()
      expect(prepared.readBilling?.()).toEqual(expected)
    })
  })

  it('catálogo indisponível e sem cópia: Chat Completions', async () => {
    mocks.fetch.mockRejectedValue(new Error('timeout'))
    const { model } = await createOpencodeGoModel('kimi')
    expect(model).toEqual({ api: 'chat', id: 'kimi' })
    expect(mocks.createOpenAI).toHaveBeenCalledWith(expect.objectContaining({ baseURL: OPENCODE_GO_API_BASES['chat-completions'], name: 'opencodeGo' }))
  })

  it('catálogo cai depois de lido: usa o último catálogo lido', async () => {
    mocks.fetch.mockResolvedValueOnce(status(200, { data: [{ id: 'gpt-go', api: { responses: {} } }] }))
    await listOpencodeGoModels()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 10 * 60_000)
    mocks.fetch.mockRejectedValue(new Error('timeout'))
    const { model } = await createOpencodeGoModel('gpt-go')
    vi.useRealTimers()
    expect(model).toEqual({ api: 'responses', id: 'gpt-go' })
  })

  it('listar com HTTP 401 devolve a mensagem acionável', async () => {
    mocks.fetch.mockResolvedValue(status(401))
    await expect(listOpencodeGoModels()).rejects.toThrow('recusou a chave')
  })
})
