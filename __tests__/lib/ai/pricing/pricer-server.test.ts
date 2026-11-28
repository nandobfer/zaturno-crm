import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * ZC-63 (portado do Opex OPE-203): o catálogo de preços tem prazo próprio e recebe o sinal de quem pediu; falhou,
 * vale a última cópia boa (memória, depois o banco) com aviso no log; sem cópia, as chamadas ficam sem preço com o
 * motivo; cancelamento de quem pediu propaga. Só no CRM: Vercel AI Gateway (informado; "0"/BYOK pelo catálogo) e JEV.
 */

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  warn: vi.fn(),
  stored: null as null | { data: unknown; fetchedAt: Date },
}))

vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: vi.fn(async () => ({ offPeakHolidays: '' })) }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({}), debugFetch: (_dbg: unknown, _label: string, url: string, init: RequestInit) => mocks.fetch(url, init) }))
// ZC-71: o catálogo do models.dev (cache, cópia no banco e janela de falha) é do módulo `@nandobfer/integracoes/models-dev`.
vi.mock('@/lib/integrations/runtime', () => ({}))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: mocks.warn, info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(async () => undefined) }))
vi.mock('@/lib/db/models/AiPriceCatalog', () => ({
  AiPriceCatalog: { findOne: () => ({ lean: async () => mocks.stored }), updateOne: vi.fn(async () => ({})) },
}))

import { modelsDevServer } from '@nandobfer/integracoes/models-dev/server'
import { MODELS_DEV_MODULE_OPTIONS, createStepPricer, loadModelsDevCatalog, resetPricingCacheForTests } from '@/lib/ai/pricing/server'
import { startModuleRuntime } from '../../../helpers/module-runtime'

const tokens = { input: 1_000_000, noCache: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: null }
const body = { anthropic: { models: { 'claude-sonnet-4-6': { cost: { input: 3, output: 15 } } } } }
const okResponse = () => new Response(JSON.stringify(body), { status: 200 })

beforeEach(async () => {
  await startModuleRuntime({
    adapters: [modelsDevServer(MODELS_DEV_MODULE_OPTIONS)],
    values: { models_dev: () => ({ apiUrl: 'https://models.dev/api.json' }) },
    logger: { warn: (obj, msg) => mocks.warn(obj, msg), info: vi.fn(), error: vi.fn() },
  })
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => mocks.fetch(url, init))
  resetPricingCacheForTests()
  mocks.fetch.mockReset()
  mocks.warn.mockReset()
  mocks.stored = null
})

describe('catálogo do models.dev', () => {
  it('a busca recebe o sinal de quem pediu (combinado ao prazo próprio)', async () => {
    mocks.fetch.mockImplementation(async () => okResponse())
    const controller = new AbortController()
    const pricer = await createStepPricer({ provider: 'anthropic', model: 'claude-sonnet-4-6', signal: controller.signal })
    const signal = mocks.fetch.mock.calls[0]![1].signal as AbortSignal
    expect(signal).toBeInstanceOf(AbortSignal)
    expect(signal.aborted).toBe(false)
    controller.abort()
    expect(signal.aborted).toBe(true)
    expect(pricer.price(tokens, new Date()).usd).toBe(3)
  })

  it('cancelamento interrompe uma busca travada e propaga (não vira "sem preço")', async () => {
    mocks.fetch.mockImplementation((_url: string, init: RequestInit) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason))))
    const controller = new AbortController()
    const pending = createStepPricer({ provider: 'anthropic', model: 'claude-sonnet-4-6', signal: controller.signal })
    await vi.waitFor(() => expect(mocks.fetch).toHaveBeenCalled())
    controller.abort(new Error('cancelado'))
    await expect(pending).rejects.toThrow('cancelado')
  })

  it('falhou: usa o último catálogo lido em memória, com aviso no log', async () => {
    mocks.fetch.mockImplementationOnce(async () => okResponse())
    await loadModelsDevCatalog()
    mocks.fetch.mockImplementationOnce(async () => new Response('erro', { status: 503 }))
    const copy = await loadModelsDevCatalog(undefined, { fresh: true })
    expect(copy?.data.anthropic?.['claude-sonnet-4-6']).toBeTruthy()
    expect(mocks.warn).toHaveBeenCalledWith(expect.objectContaining({ err: expect.stringContaining('503') }), expect.stringContaining('último catálogo'))
  })

  it('sem memória: usa a cópia gravada no banco', async () => {
    mocks.stored = { data: { anthropic: { 'claude-sonnet-4-6': { input: 3, output: 15 } } }, fetchedAt: new Date('2026-11-20T00:00:00Z') }
    mocks.fetch.mockRejectedValue(new Error('fetch failed'))
    const pricer = await createStepPricer({ provider: 'anthropic', model: 'claude-sonnet-4-6' })
    expect(pricer.price(tokens, new Date())).toMatchObject({ usd: 3, price: { catalogAt: '2026-11-20T00:00:00.000Z' } })
    expect(mocks.warn).toHaveBeenCalledWith(expect.anything(), expect.stringContaining('gravada no banco'))
  })

  it('falha registrada por 90 s: as chamadas seguintes não buscam de novo (nem esperam o prazo); depois da janela, tenta outra vez', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-27T12:00:00Z'))
    try {
      mocks.fetch.mockRejectedValue(new Error('fetch failed'))
      await createStepPricer({ provider: 'anthropic', model: 'claude-sonnet-4-6' })
      expect(mocks.fetch).toHaveBeenCalledTimes(1)
      const warns = mocks.warn.mock.calls.length
      now.mockReturnValue(Date.parse('2026-11-27T12:01:29Z'))
      for (let i = 0; i < 5; i++) {
        const pricer = await createStepPricer({ provider: 'anthropic', model: 'claude-sonnet-4-6' })
        expect(pricer.price(tokens, new Date()).missingReason).toBe('Catálogo de preços do models.dev indisponível')
      }
      expect(mocks.fetch).toHaveBeenCalledTimes(1)
      expect(mocks.warn.mock.calls.length).toBe(warns)
      // Passada a janela, a fonte é consultada de novo.
      mocks.fetch.mockImplementationOnce(async () => okResponse())
      now.mockReturnValue(Date.parse('2026-11-27T12:01:31Z'))
      const recovered = await createStepPricer({ provider: 'anthropic', model: 'claude-sonnet-4-6' })
      expect(mocks.fetch).toHaveBeenCalledTimes(2)
      expect(recovered.price(tokens, new Date()).usd).toBe(3)
    } finally {
      now.mockRestore()
    }
  })

  it('na janela de falha com cópia do banco, usa a cópia sem buscar de novo', async () => {
    mocks.stored = { data: { anthropic: { 'claude-sonnet-4-6': { input: 3, output: 15 } } }, fetchedAt: new Date('2026-11-20T00:00:00Z') }
    mocks.fetch.mockRejectedValue(new Error('fetch failed'))
    await createStepPricer({ provider: 'anthropic', model: 'claude-sonnet-4-6' })
    const again = await createStepPricer({ provider: 'anthropic', model: 'claude-sonnet-4-6' })
    expect(again.price(tokens, new Date()).usd).toBe(3)
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
  })

  it('sem nenhuma cópia: passos sem preço com o motivo e log', async () => {
    mocks.fetch.mockRejectedValue(new Error('fetch failed'))
    const pricer = await createStepPricer({ provider: 'anthropic', model: 'claude-sonnet-4-6' })
    expect(pricer.price(tokens, new Date())).toMatchObject({ usd: null, missingReason: 'Catálogo de preços do models.dev indisponível' })
    expect(mocks.warn).toHaveBeenCalledWith(expect.anything(), expect.stringContaining('sem cópia anterior'))
  })
})

describe('outras fontes', () => {
  it('Command Code: catálogo ?view=client com o sinal de quem pediu; modelo sem preço tem o motivo', async () => {
    mocks.fetch.mockImplementation(async () => new Response(JSON.stringify({ data: [{ id: 'gpt-x', pricing: { inputCost: 1, outputCost: 2 } }] }), { status: 200 }))
    const controller = new AbortController()
    const signal = controller.signal
    const pricer = await createStepPricer({ provider: 'command-code', model: 'gpt-x', signal })
    expect(mocks.fetch.mock.calls[0]![0]).toBe('https://api.commandcode.ai/provider/v1/models?view=client')
    controller.abort()
    expect((mocks.fetch.mock.calls[0]![1].signal as AbortSignal).aborted).toBe(true)
    expect(pricer.price(tokens, new Date()).usd).toBe(1)
    const other = await createStepPricer({ provider: 'command-code', model: 'outro', signal })
    expect(other.price(tokens, new Date()).missingReason).toContain('outro')
  })

  it('OpenCode Go: custo de tabela vem da resposta; DeepSeek: modelo fora da tabela tem o motivo', async () => {
    const go = await createStepPricer({ provider: 'opencode-go', model: 'kimi' })
    expect(go.price(tokens, new Date(), { source: 'go', allowanceUsd: 0.1, listCostUsd: 0.2 }).usd).toBe(0.2)
    const deepseek = await createStepPricer({ provider: 'deepseek', model: 'deepseek-chat' })
    expect(deepseek.price(tokens, new Date()).missingReason).toContain('tabela oficial do DeepSeek')
  })

  it('Vercel AI Gateway: custo informado vale direto; "0" (BYOK) ou ausente usa o catálogo (US$ por token → por 1M)', async () => {
    mocks.fetch.mockImplementation(async () => new Response(JSON.stringify({ data: [{ id: 'openai/gpt-5', type: 'language', pricing: { input: '0.00000125', output: '0.00001' } }] }), { status: 200 }))
    const pricer = await createStepPricer({ provider: 'vercel-gateway', model: 'openai/gpt-5' })
    expect(pricer.price(tokens, new Date(), null, 0.42)).toMatchObject({ usd: 0.42, source: 'vercel-gateway-reported' })
    expect(pricer.price(tokens, new Date(), null, 0)).toMatchObject({ usd: 1.25, source: 'vercel-gateway-catalog' })
    expect(pricer.price(tokens, new Date(), null, null)).toMatchObject({ usd: 1.25, source: 'vercel-gateway-catalog' })
    const unknown = await createStepPricer({ provider: 'vercel-gateway', model: 'xai/grok' })
    expect(unknown.price(tokens, new Date(), null, 0)).toMatchObject({ usd: null, missingReason: expect.stringContaining('xai/grok') })
  })

  it('JEV: US$ 0,042 por 1M de entrada; saída gratuita', async () => {
    const jev = await createStepPricer({ provider: 'jev', model: 'jev-1' })
    expect(jev.price({ ...tokens, output: 5_000_000 }, new Date())).toMatchObject({ usd: 0.042, source: 'jev-tariff' })
  })
})
