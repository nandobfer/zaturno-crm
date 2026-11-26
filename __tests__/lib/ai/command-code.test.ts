import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  createOpenAI: vi.fn(),
  createAnthropic: vi.fn(),
  debug: { request: vi.fn(), response: vi.fn(), error: vi.fn() },
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/debug', () => ({
  integrationDebug: () => mocks.debug,
  debugFetch: (_debug: unknown, _label: string, url: string, init: RequestInit) => mocks.fetch(url, init),
}))
vi.mock('@/lib/integrations/config', async () => ({
  ...((await vi.importActual('@/lib/integrations/config')) as object),
  getIntegrationConfig: vi.fn(async () => ({})),
}))
vi.mock('@/lib/ai/jev', () => ({ listJevModels: vi.fn() }))
vi.mock('@ai-sdk/openai', () => ({ createOpenAI: mocks.createOpenAI }))
vi.mock('@ai-sdk/anthropic', () => ({ createAnthropic: mocks.createAnthropic }))

import { COMMAND_CODE_BASE_URL, commandCodeRoute, commandCodeStatusMessage, commandCodeVariants, toCommandCodeModels } from '@/lib/ai/command-code-models'
import { clearCommandCodeCatalogCache, COMMAND_CODE_PROBE_MODEL, createCommandCodeModel, listCommandCodeModels, verifyCommandCodeKey } from '@/lib/ai/command-code'
import { AiProviderError } from '@/lib/ai/errors'
import { listProviderModels, prepareLanguageModel } from '@/lib/ai/provider-clients'
import { mockAiKeyRing } from '../../helpers/ai-key-ring'

const status = (code: number, body: unknown = {}) => new Response(JSON.stringify(body), { status: code, headers: { 'Content-Type': 'application/json' } })
const CATALOG = [
  { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6', context_length: 1000000, supported_endpoints: ['/messages'] },
  { id: 'gpt-5.5', name: 'GPT-5.5', context_length: 1050000, supported_endpoints: ['/chat/completions', '/responses'] },
  { id: 'deepseek/deepseek-v4-flash', name: 'DeepSeek V4 Flash', supported_endpoints: ['/chat/completions'] },
  { id: 'so-responses', supported_endpoints: ['/responses'] },
]

beforeEach(() => {
  vi.clearAllMocks()
  clearCommandCodeCatalogCache()
  mockAiKeyRing('ai_command_code', [{ id: 'key_bbbbbbbbbbbbbbbbbb', name: 'Principal', secret: 'cmd_teste' }])
  const chat = vi.fn((id: string) => ({ api: 'chat', id }))
  const responses = vi.fn((id: string) => ({ api: 'responses', id }))
  mocks.createOpenAI.mockImplementation((options: unknown) => Object.assign(vi.fn(), { chat, responses, options }))
  mocks.createAnthropic.mockImplementation((options: unknown) => (id: string) => ({ api: 'messages', id, options }))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('commandCodeRoute', () => {
  it('Claude vai pela Messages; com Chat Completions e Responses, prefere Chat Completions; sem catálogo, Chat Completions', () => {
    expect(commandCodeRoute(CATALOG[0])).toBe('/messages')
    expect(commandCodeRoute(CATALOG[1])).toBe('/chat/completions')
    expect(commandCodeRoute(CATALOG[3])).toBe('/responses')
    expect(commandCodeRoute(undefined)).toBe('/chat/completions')
    expect(commandCodeRoute({ id: 'x', supported_endpoints: ['/realtime'] })).toBe('/chat/completions')
  })
})

describe('toCommandCodeModels', () => {
  it('só modelos numa API suportada, com nome, contexto e grupo, ordenados por id', () => {
    const models = toCommandCodeModels([...CATALOG, { id: 'embed', supported_endpoints: ['/embeddings'] }, { id: 'sem-rota' }])
    expect(models).toEqual([
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6', variants: ['low', 'medium', 'high'], group: 'anthropic', contextWindow: 1000000 },
      { id: 'deepseek/deepseek-v4-flash', name: 'DeepSeek V4 Flash', variants: [], group: 'deepseek', contextWindow: null },
      { id: 'gpt-5.5', name: 'GPT-5.5', variants: ['low', 'medium', 'high'], group: 'openai', contextWindow: 1050000 },
      { id: 'so-responses', name: 'so-responses', variants: [], group: null, contextWindow: null },
    ])
  })

  it('variante só nos modelos que aceitam raciocínio: Claude e os de raciocínio da OpenAI', () => {
    expect(commandCodeVariants(CATALOG[0]!)).toEqual(['low', 'medium', 'high'])
    expect(commandCodeVariants(CATALOG[1]!)).toEqual(['low', 'medium', 'high'])
    expect(commandCodeVariants(CATALOG[2]!)).toEqual([])
    expect(commandCodeVariants({ id: 'gpt-4o', supported_endpoints: ['/chat/completions'] })).toEqual([])
  })
})

describe('commandCodeStatusMessage', () => {
  it('mensagens acionáveis para 401, cada 403 pelo código e 429; demais sem mensagem própria', () => {
    expect(commandCodeStatusMessage(401)).toContain('recusou a chave')
    expect(commandCodeStatusMessage(403, 'upgrade_required')).toContain('plano Go do Command Code')
    expect(commandCodeStatusMessage(403, 'model_region_unavailable')).toContain('sua região')
    expect(commandCodeStatusMessage(403, 'upstream_refused')).toContain('negou acesso')
    expect(commandCodeStatusMessage(429)).toContain('Limite de requisições')
    expect(commandCodeStatusMessage(500)).toBeNull()
  })
})

describe('verifyCommandCodeKey', () => {
  it('sonda com modelo inexistente: 400 = chave aceita', async () => {
    mocks.fetch.mockResolvedValue(status(400, { error: { code: 'unsupported_model' } }))
    await expect(verifyCommandCodeKey()).resolves.toBeUndefined()
    const [url, init] = mocks.fetch.mock.calls[0]!
    expect(url).toBe(`${COMMAND_CODE_BASE_URL}/chat/completions`)
    expect(JSON.parse(init.body).model).toBe(COMMAND_CODE_PROBE_MODEL)
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer cmd_teste')
  })

  it('401 e 403 do plano Go lançam a mensagem certa; 5xx lança; falha de rede vira erro do provedor', async () => {
    mocks.fetch.mockResolvedValueOnce(status(401, { error: { type: 'authentication_error', code: 'UNAUTHORIZED' } }))
    await expect(verifyCommandCodeKey()).rejects.toThrow('recusou a chave')
    mocks.fetch.mockResolvedValueOnce(status(403, { error: { code: 'upgrade_required' } }))
    await expect(verifyCommandCodeKey()).rejects.toThrow('plano Go do Command Code')
    mocks.fetch.mockResolvedValueOnce(status(429, { error: { type: 'rate_limit_error' } }))
    await expect(verifyCommandCodeKey()).rejects.toThrow('Limite de requisições')
    mocks.fetch.mockResolvedValueOnce(status(503))
    await expect(verifyCommandCodeKey()).rejects.toThrow('HTTP 503')
    mocks.fetch.mockRejectedValueOnce(new Error('ECONNRESET'))
    const error = await verifyCommandCodeKey().catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(AiProviderError)
    expect((error as Error).message).toBe('Não foi possível conectar ao Command Code: ECONNRESET')
  })
})

describe('createCommandCodeModel', () => {
  it('Messages, Chat Completions e Responses pela SDK certa, com a base da Provider API e o id da chave em uso', async () => {
    mocks.fetch.mockResolvedValue(status(200, { data: CATALOG }))
    const claude = await createCommandCodeModel('claude-sonnet-4-6')
    expect(claude.model).toMatchObject({ api: 'messages', id: 'claude-sonnet-4-6', options: { apiKey: 'cmd_teste', baseURL: 'https://api.commandcode.ai/provider/v1' } })
    expect(claude.currentKeyId()).toBe('key_bbbbbbbbbbbbbbbbbb')
    expect((await createCommandCodeModel('gpt-5.5')).model).toEqual({ api: 'chat', id: 'gpt-5.5' })
    expect(mocks.createOpenAI).toHaveBeenLastCalledWith(expect.objectContaining({ baseURL: COMMAND_CODE_BASE_URL, name: 'commandCode' }))
    expect((await createCommandCodeModel('so-responses')).model).toEqual({ api: 'responses', id: 'so-responses' })
  })

  it('catálogo indisponível e sem cópia: Chat Completions', async () => {
    mocks.fetch.mockRejectedValue(new Error('timeout'))
    expect((await createCommandCodeModel('kimi')).model).toEqual({ api: 'chat', id: 'kimi' })
  })

  it('catálogo cai depois de lido: usa o último catálogo lido', async () => {
    mocks.fetch.mockResolvedValueOnce(status(200, { data: CATALOG }))
    await listCommandCodeModels()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 10 * 60_000)
    mocks.fetch.mockRejectedValue(new Error('timeout'))
    const { model } = await createCommandCodeModel('claude-sonnet-4-6')
    vi.useRealTimers()
    expect(model).toMatchObject({ api: 'messages', id: 'claude-sonnet-4-6' })
  })

  it('o fetch das SDKs põe o Bearer da chave em uso e não registra o corpo no debug', async () => {
    mocks.fetch.mockResolvedValue(status(200, { data: CATALOG }))
    const network = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', network)
    const { model } = await createCommandCodeModel('claude-sonnet-4-6')
    const sdkFetch = (model as unknown as { options: { fetch: typeof fetch } }).options.fetch
    await sdkFetch(`${COMMAND_CODE_BASE_URL}/messages`, { method: 'POST', headers: { 'x-api-key': 'cmd_teste' }, body: '{"messages":["segredo do cliente"]}' })
    const [url, init] = network.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.commandcode.ai/provider/v1/messages')
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer cmd_teste')
    expect(JSON.stringify(mocks.debug.request.mock.calls)).not.toContain('segredo do cliente')
    expect(mocks.debug.request.mock.calls[0]![1]).toMatchObject({ body: '(corpo omitido)' })
  })

  it('listar com HTTP 401 devolve a mensagem acionável', async () => {
    mocks.fetch.mockResolvedValue(status(401, { error: { code: 'UNAUTHORIZED' } }))
    await expect(listCommandCodeModels()).rejects.toThrow('recusou a chave')
  })

  it('duas chaves em uso: sem saldo (402) na primeira, a geração segue na segunda com o Bearer dela', async () => {
    mockAiKeyRing('ai_command_code', [
      { id: 'key_aaaaaaaaaaaaaaaaaa', name: 'Sem saldo', secret: 'cmd_a' },
      { id: 'key_bbbbbbbbbbbbbbbbbb', name: 'Reserva', secret: 'cmd_b' },
    ])
    mocks.fetch.mockResolvedValue(status(200, { data: CATALOG }))
    const network = vi.fn(async (_url: string, init: RequestInit) => new Response('{}', { status: new Headers(init.headers).get('Authorization') === 'Bearer cmd_a' ? 402 : 200 }))
    vi.stubGlobal('fetch', network)
    const { currentKeyId } = await createCommandCodeModel('gpt-5.5')
    const options = mocks.createOpenAI.mock.calls.at(-1)![0] as { fetch: typeof fetch; apiKey: string }
    expect(options.apiKey).toBe('cmd_a')
    const response = await options.fetch(`${COMMAND_CODE_BASE_URL}/chat/completions`, { method: 'POST', headers: { Authorization: 'Bearer cmd_a' }, body: '{}' })
    expect(response.status).toBe(200)
    expect(network.mock.calls.map((call) => new Headers((call as unknown as [string, RequestInit])[1].headers).get('Authorization'))).toEqual(['Bearer cmd_a', 'Bearer cmd_b'])
    expect(currentKeyId()).toBe('key_bbbbbbbbbbbbbbbbbb')
  })
})

describe('provider-clients com o Command Code', () => {
  it('lista os modelos pelo catálogo do Command Code', async () => {
    mocks.fetch.mockResolvedValue(status(200, { data: CATALOG }))
    expect((await listProviderModels('command-code')).map((model) => model.id)).toEqual(['claude-sonnet-4-6', 'deepseek/deepseek-v4-flash', 'gpt-5.5', 'so-responses'])
  })

  it('variante válida vai em `reasoning`; inválida é descartada; o consumo leva o id da chave', async () => {
    mocks.fetch.mockResolvedValue(status(200, { data: CATALOG }))
    const prepared = await prepareLanguageModel('command-code', 'claude-sonnet-4-6', 'high')
    expect(prepared).toMatchObject({ reasoning: 'high', apiKeyId: 'key_bbbbbbbbbbbbbbbbbb' })
    expect((await prepareLanguageModel('command-code', 'gpt-5.5', 'turbo')).reasoning).toBeUndefined()
  })
})
