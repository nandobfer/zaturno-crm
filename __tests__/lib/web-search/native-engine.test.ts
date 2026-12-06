import { beforeEach, describe, expect, it, vi } from 'vitest'

/** ZC-85: motor "Nativo" — a busca é a ferramenta nativa do provedor do modelo da tentativa em andamento. */

const mocks = vi.hoisted(() => ({ generate: vi.fn(), tools: vi.fn(), direct: vi.fn() }))

vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generate }))
vi.mock('@nandobfer/integracoes/ia/server', () => ({ nativeWebTools: mocks.tools }))
vi.mock('@/lib/web-search/direct/reader', () => ({ readPagesDirect: mocks.direct }))

import { createNativeEngine } from '@/lib/web-search/native/engine'
import type { AiModelChoice } from '@/lib/ai/fallback'

const SEARCH = { id: 'openai.web_search' }
const READ = { id: 'google.url_context' }
let modelo: AiModelChoice | null
const onUsage = vi.fn()
const engine = () => createNativeEngine({ companyId: 'c1', feature: 'garimpeiro', modelo: () => modelo, onUsage })
const query = { consulta: 'distribuidoras de bebidas em Campinas', quantidade: 2, maxCaracteres: 20 }

beforeEach(() => {
  vi.clearAllMocks()
  modelo = { provider: 'openai', model: 'gpt-5', variant: 'high' }
  mocks.tools.mockImplementation(async (provider: string) => (provider === 'openai' ? { busca: SEARCH, leitura: null } : provider === 'gemini' ? { busca: SEARCH, leitura: READ } : { busca: null, leitura: null }))
  mocks.direct.mockResolvedValue({ ok: true, data: [{ url: 'https://a.com', titulo: 'A', texto: 'direto' }], durationMs: 1, motor: 'Leitura direta' })
})

describe('busca do motor Nativo', () => {
  it('modelo com busca nativa: chamada separada no MESMO modelo da tentativa, sem reservas, e a lista traduzida', async () => {
    mocks.generate.mockResolvedValueOnce({
      ok: true,
      text: '```json\n[{"titulo":"Bebidas Sul","url":"https://bebidassul.com.br","trecho":"Distribuidora em Campinas desde 1990"},{"titulo":"x","url":"javascript:1","trecho":""}]\n```',
      sources: [{ url: 'https://bebidassul.com.br', titulo: 'Bebidas Sul' }],
    })
    const result = await engine().search(query)
    expect(result).toEqual({ ok: true, data: [{ titulo: 'Bebidas Sul', url: 'https://bebidassul.com.br', texto: 'Distribuidora em Cam' }], durationMs: expect.any(Number), motor: 'Nativo' })
    const call = mocks.generate.mock.calls[0]![0]
    expect(call).toMatchObject({ provider: 'openai', model: 'gpt-5', variant: 'high', fallbacks: [], usage: { feature: 'garimpeiro', companyId: 'c1' }, onUsage })
    expect(call.tools).toEqual({ web: SEARCH })
  })

  it('lê o modelo na hora de cada busca (o fallback de modelo pode trocar o provedor)', async () => {
    mocks.generate.mockResolvedValue({ ok: true, text: '[]', sources: [{ url: 'https://a.com', titulo: null }] })
    const native = engine()
    await native.search(query)
    modelo = { provider: 'gemini', model: 'gemini-3-pro', variant: null }
    await native.search(query)
    expect(mocks.generate.mock.calls.map((call) => call[0].provider)).toEqual(['openai', 'gemini'])
  })

  it('sem JSON, usa as fontes da busca', async () => {
    mocks.generate.mockResolvedValueOnce({ ok: true, text: 'Encontrei estas empresas.', sources: [{ url: 'https://a.com', titulo: 'A' }, { url: 'https://b.com', titulo: null }] })
    expect(await engine().search(query)).toMatchObject({ ok: true, data: [{ titulo: 'A', url: 'https://a.com', texto: '' }, { titulo: 'https://b.com', url: 'https://b.com' }] })
  })

  it('provedor sem ferramenta: indisponível sem chamar a IA', async () => {
    modelo = { provider: 'deepseek', model: 'deepseek-chat' }
    expect(await engine().search(query)).toMatchObject({ ok: false, tipo: 'indisponivel' })
    expect(mocks.generate).not.toHaveBeenCalled()
  })

  it('API recusa a ferramenta ou o modelo não busca (nenhuma fonte): indisponível; cancelamento é erro', async () => {
    mocks.generate.mockResolvedValueOnce({ ok: false, error: 'tool not supported', failure: 'provider' })
    expect(await engine().search(query)).toMatchObject({ ok: false, tipo: 'indisponivel' })
    mocks.generate.mockResolvedValueOnce({ ok: true, text: '[{"titulo":"Inventada","url":"https://inventada.com","trecho":""}]', sources: [] })
    expect(await engine().search(query)).toMatchObject({ ok: false, tipo: 'indisponivel' })
    mocks.generate.mockResolvedValueOnce({ ok: false, error: 'abort', failure: 'aborted' })
    expect(await engine().search(query)).toMatchObject({ ok: false, tipo: 'erro' })
  })
})

describe('leitura do motor Nativo', () => {
  it('provedor com leitor nativo: transcrição do modelo', async () => {
    modelo = { provider: 'gemini', model: 'gemini-3-pro' }
    mocks.generate.mockResolvedValueOnce({ ok: true, text: '[{"url":"https://a.com","titulo":"A","texto":"WhatsApp +55 11 99999-0000"}]', sources: [] })
    expect(await engine().contents({ urls: ['https://a.com'] })).toMatchObject({ ok: true, motor: 'Nativo', data: [{ url: 'https://a.com', texto: 'WhatsApp +55 11 99999-0000' }] })
    expect(mocks.generate.mock.calls[0]![0].tools).toEqual({ web: READ })
    expect(mocks.direct).not.toHaveBeenCalled()
  })

  it('sem leitor nativo (OpenAI) ou com o leitor falhando: o servidor abre a página direto', async () => {
    expect(await engine().contents({ urls: ['https://a.com'] })).toMatchObject({ ok: true, motor: 'Nativo', data: [{ texto: 'direto' }] })
    expect(mocks.generate).not.toHaveBeenCalled()
    modelo = { provider: 'gemini', model: 'gemini-3-pro' }
    mocks.generate.mockResolvedValueOnce({ ok: false, error: 'x', failure: 'provider' })
    expect(await engine().contents({ urls: ['https://a.com'] })).toMatchObject({ ok: true, data: [{ texto: 'direto' }] })
    expect(mocks.direct).toHaveBeenCalledTimes(2)
  })
})
