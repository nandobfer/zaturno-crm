import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  createGateway: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/integrations/debug', () => ({
  integrationDebug: () => ({ request: vi.fn(), response: vi.fn(), error: vi.fn() }),
  debugFetch: (_debug: unknown, _label: string, url: string, init: RequestInit) => mocks.fetch(url, init),
  sdkDebugFetch: () => mocks.fetch,
}))
vi.mock('@ai-sdk/gateway', () => ({ createGateway: mocks.createGateway }))

import { gatewayCostOf, parseUsd, toVercelGatewayCredits, toVercelGatewayModels, VERCEL_GATEWAY_CREDITS_URL, VERCEL_GATEWAY_MODELS_URL } from '@/lib/ai/vercel-gateway-models'
import { createVercelGatewayModel, getVercelGatewayCredits, getVercelGatewayCreditsTotal, listVercelGatewayModels, verifyVercelGatewayKey } from '@/lib/ai/vercel-gateway'
import { mockAiKeyRing } from '../../helpers/ai-key-ring'
import { prepareLanguageModel } from '@/lib/ai/provider-clients'
import { AiProviderError } from '@/lib/ai/errors'
import { getAiProvider, supportsTranscriptionMode, transcriptionModesOf } from '@/lib/ai/providers'

const status = (code: number, body: unknown = {}) => new Response(JSON.stringify(body), { status: code, headers: { 'Content-Type': 'application/json' } })

/** Trecho real da lista pública `GET https://ai-gateway.vercel.sh/v1/models` (campos usados). */
const RAW = [
  { id: 'openai/text-embedding-3-small', name: 'Embedding', type: 'embedding', owned_by: 'openai' },
  {
    id: 'anthropic/claude-sonnet-4.5',
    name: 'Claude Sonnet 4.5',
    type: 'language',
    owned_by: 'anthropic',
    context_window: 1000000,
    reasoning_options: [{ type: 'toggle' }, { type: 'budget_tokens', min: 1024 }],
  },
  {
    id: 'google/gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    type: 'language',
    owned_by: 'google',
    context_window: 1048576,
    reasoning_options: [{ type: 'effort', values: ['low', 'medium', 'high'] }, { type: 'budget_tokens', min: 128 }],
  },
  { id: 'alibaba/qwen3.7-max', name: 'Qwen 3.7 Max', type: 'language', owned_by: 'alibaba', reasoning_options: [{ type: 'effort', values: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] }] },
]

beforeEach(() => {
  vi.clearAllMocks()
  mockAiKeyRing('ai_vercel_gateway', [{ id: 'key_bbbbbbbbbbbbbbbbbb', name: 'Principal', secret: 'vck_teste' }])
  mocks.createGateway.mockImplementation((options: unknown) => Object.assign((id: string) => ({ id, options })))
})

describe('provedor Vercel AI Gateway', () => {
  it('gera texto com ferramentas, foto, áudio e arquivos; transcreve só pelo arquivo; custo informado pelo provedor', () => {
    const def = getAiProvider('vercel-gateway')
    expect(def).toMatchObject({ integrationId: 'ai_vercel_gateway', supportsTextGeneration: true, supportsTools: true, supportsImage: true, supportsAudio: true, supportsFiles: true, supportsTranscription: false, usageCost: 'reported' })
    expect(transcriptionModesOf(def)).toEqual(['arquivo'])
    expect(supportsTranscriptionMode('vercel-gateway', 'dedicado')).toBe(false)
  })
})

describe('toVercelGatewayModels', () => {
  it('só modelos de linguagem, com variantes de esforço aceitas pela AI SDK, grupo pelo dono e janela de contexto', () => {
    expect(toVercelGatewayModels(RAW)).toEqual([
      { id: 'alibaba/qwen3.7-max', name: 'Qwen 3.7 Max', variants: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'], group: 'alibaba', contextWindow: null },
      { id: 'anthropic/claude-sonnet-4.5', name: 'Claude Sonnet 4.5', variants: [], group: 'anthropic', contextWindow: 1000000 },
      { id: 'google/gemini-2.5-pro', name: 'Gemini 2.5 Pro', variants: ['low', 'medium', 'high'], group: 'google', contextWindow: 1048576 },
    ])
  })
})

describe('listVercelGatewayModels', () => {
  it('lê a lista do Gateway com a chave em uso', async () => {
    mocks.fetch.mockResolvedValueOnce(status(200, { data: RAW }))
    const models = await listVercelGatewayModels()
    expect(models.map((model) => model.id)).toEqual(['alibaba/qwen3.7-max', 'anthropic/claude-sonnet-4.5', 'google/gemini-2.5-pro'])
    expect(mocks.fetch).toHaveBeenCalledWith(VERCEL_GATEWAY_MODELS_URL, expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer vck_teste' }) }))
  })

  it('chave recusada vira mensagem acionável em pt-BR', async () => {
    mocks.fetch.mockResolvedValueOnce(status(401))
    await expect(listVercelGatewayModels()).rejects.toThrow(/recusou a chave \(HTTP 401\)/)
  })
})

describe('créditos e teste de conexão', () => {
  it('saldo e total usado vêm do /v1/credits (números em texto viram número)', async () => {
    mocks.fetch.mockResolvedValueOnce(status(200, { balance: '95.50', total_used: '4.50' }))
    expect(await getVercelGatewayCredits()).toEqual({ balance: 95.5, totalUsed: 4.5 })
    expect(mocks.fetch).toHaveBeenCalledWith(VERCEL_GATEWAY_CREDITS_URL, expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer vck_teste' }) }))
  })

  it('o sinal de quem chamou vai ao fetch (teste de conexão tem teto de tempo)', async () => {
    const controller = new AbortController()
    mocks.fetch.mockResolvedValueOnce(status(200, { balance: '1', total_used: '0' }))
    await verifyVercelGatewayKey(controller.signal)
    expect(mocks.fetch).toHaveBeenCalledWith(VERCEL_GATEWAY_CREDITS_URL, expect.objectContaining({ signal: controller.signal }))
  })

  it('cancelamento/estouro de tempo do sinal vira mensagem de interrupção', async () => {
    mocks.fetch.mockRejectedValueOnce(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }))
    await expect(getVercelGatewayCredits(AbortSignal.timeout(1))).rejects.toThrow('A consulta ao Vercel AI Gateway foi interrompida ou excedeu o tempo limite')
  })

  it('falha de rede (sem resposta) vira "Não foi possível conectar", não HTTP 500', async () => {
    mocks.fetch.mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(getVercelGatewayCredits()).rejects.toThrow('Não foi possível conectar ao Vercel AI Gateway: fetch failed')
  })

  it('a chave é conferida pelos créditos: 401 → chave recusada; 402 → sem créditos', async () => {
    mocks.fetch.mockResolvedValueOnce(status(401))
    const error = await verifyVercelGatewayKey().catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(AiProviderError)
    expect((error as Error).message).toMatch(/recusou a chave \(HTTP 401\)/)
    mocks.fetch.mockResolvedValueOnce(status(402))
    await expect(verifyVercelGatewayKey()).rejects.toThrow(/Sem créditos no Vercel AI Gateway/)
  })

  it('outro status de erro cita o status; corpo sem os campos fica "não informado"', async () => {
    mocks.fetch.mockResolvedValueOnce(status(500))
    await expect(getVercelGatewayCredits()).rejects.toThrow('O Vercel AI Gateway respondeu HTTP 500 ao consultar os créditos')
    mocks.fetch.mockResolvedValueOnce(status(200, {}))
    expect(await getVercelGatewayCredits()).toEqual({ balance: null, totalUsed: null })
  })
})

describe('créditos somados entre as chaves', () => {
  const bearer = (init: RequestInit) => (init.headers as Record<string, string>).Authorization
  const keys = [
    { id: 'key_aaaaaaaaaaaaaaaaaa', name: 'Time A', secret: 'vck_a' },
    { id: 'key_bbbbbbbbbbbbbbbbbb', name: 'Time B', secret: 'vck_b', inactive: true },
  ]

  it('soma saldo e total usado de todas as chaves cadastradas, inclusive as fora de uso', async () => {
    mockAiKeyRing('ai_vercel_gateway', keys)
    mocks.fetch.mockImplementation(async (_url: string, init: RequestInit) => status(200, bearer(init) === 'Bearer vck_a' ? { balance: '10', total_used: '1' } : { balance: '5.5', total_used: '2' }))
    expect(await getVercelGatewayCreditsTotal()).toEqual({ balance: 15.5, totalUsed: 3, keys: { total: 2, ok: 2, failures: [] } })
    expect(mocks.fetch.mock.calls.map(([, init]) => bearer(init as RequestInit)).sort()).toEqual(['Bearer vck_a', 'Bearer vck_b'])
  })

  it('chave que falha fica fora da soma e aparece nas falhas', async () => {
    mockAiKeyRing('ai_vercel_gateway', keys)
    mocks.fetch.mockImplementation(async (_url: string, init: RequestInit) => (bearer(init) === 'Bearer vck_a' ? status(200, { balance: '10', total_used: '1' }) : status(401)))
    const total = await getVercelGatewayCreditsTotal()
    expect(total).toMatchObject({ balance: 10, totalUsed: 1, keys: { total: 2, ok: 1 } })
    expect(total.keys.failures).toEqual([{ name: 'Time B', message: expect.stringMatching(/recusou a chave/) }])
  })

  it('todas falhando: erro do provedor (a rota responde 502)', async () => {
    mockAiKeyRing('ai_vercel_gateway', keys)
    mocks.fetch.mockResolvedValue(status(401))
    await expect(getVercelGatewayCreditsTotal()).rejects.toThrow(/Nenhuma chave do Vercel AI Gateway respondeu: “Time A”/)
  })

  it('chaveiro vazio com chave no .env: soma só a do .env', async () => {
    mockAiKeyRing('ai_vercel_gateway', [])
    process.env.AI_GATEWAY_API_KEY = 'vck_env'
    mocks.fetch.mockResolvedValue(status(200, { balance: '7', total_used: '0' }))
    expect(await getVercelGatewayCreditsTotal()).toEqual({ balance: 7, totalUsed: 0, keys: { total: 1, ok: 1, failures: [] } })
    expect(bearer(mocks.fetch.mock.calls[0]![1] as RequestInit)).toBe('Bearer vck_env')
    delete process.env.AI_GATEWAY_API_KEY
  })
})

describe('toVercelGatewayCredits', () => {
  it('lê balance/total_used (e totalUsed por segurança); inválido vira null', () => {
    expect(toVercelGatewayCredits({ balance: '10', total_used: '2' })).toEqual({ balance: 10, totalUsed: 2 })
    expect(toVercelGatewayCredits({ balance: '10', totalUsed: '2' })).toEqual({ balance: 10, totalUsed: 2 })
    expect(toVercelGatewayCredits({ balance: 'abc', total_used: -1 })).toEqual({ balance: null, totalUsed: null })
  })
})

describe('geração pelo Gateway', () => {
  it('prepara o modelo com a chave em uso, informada para o consumo', async () => {
    const { model, currentKeyId } = await createVercelGatewayModel('anthropic/claude-sonnet-4.5')
    expect(mocks.createGateway).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'vck_teste' }))
    expect(model).toMatchObject({ id: 'anthropic/claude-sonnet-4.5' })
    expect(currentKeyId()).toBe('key_bbbbbbbbbbbbbbbbbb')
  })

  it('prepareLanguageModel passa o esforço pela opção reasoning e lê o custo das etapas', async () => {
    const prepared = await prepareLanguageModel('vercel-gateway', 'google/gemini-2.5-pro', 'high')
    expect(prepared.reasoning).toBe('high')
    expect(prepared.apiKeyId).toBe('key_bbbbbbbbbbbbbbbbbb')
    expect(prepared.readCost?.({ steps: [{ providerMetadata: { gateway: { cost: '0.002' } } }] })).toBe(0.002)
    expect((await prepareLanguageModel('vercel-gateway', 'm/x', 'max')).reasoning).toBeUndefined()
  })
})

describe('gatewayCostOf (custo informado pelo Gateway)', () => {
  const step = (cost: unknown) => ({ providerMetadata: { gateway: { cost, generationId: 'gen_1' } } })

  it('com custo: uma etapa', () => {
    expect(gatewayCostOf([step('0.00849')])).toBe(0.00849)
  })

  it('várias etapas na mesma chamada (laço de ferramentas): soma', () => {
    expect(gatewayCostOf([step('0.001'), step(0.002), step('0.0005')])).toBeCloseTo(0.0035, 10)
  })

  it('sem custo: nenhuma etapa, metadado ausente ou uma etapa sem custo → sem custo (nunca zero)', () => {
    expect(gatewayCostOf([])).toBeNull()
    expect(gatewayCostOf(undefined)).toBeNull()
    expect(gatewayCostOf([{ providerMetadata: undefined }])).toBeNull()
    expect(gatewayCostOf([step('0.001'), { providerMetadata: { gateway: { generationId: 'gen_2' } } }])).toBeNull()
    expect(gatewayCostOf([step('abc')])).toBeNull()
  })

  it('BYOK informa "0": custo conhecido igual a zero', () => {
    expect(gatewayCostOf([step('0')])).toBe(0)
  })

  it('parseUsd recusa negativo e vazio', () => {
    expect(parseUsd('-1')).toBeNull()
    expect(parseUsd('')).toBeNull()
    expect(parseUsd(1.5)).toBe(1.5)
  })
})
