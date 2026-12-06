import { beforeEach, describe, expect, it, vi } from 'vitest'

/** ZC-85: motor "Nativo" — a busca é a ferramenta nativa do provedor do modelo da tentativa em andamento. */

const mocks = vi.hoisted(() => ({ generate: vi.fn(), tools: vi.fn(), direct: vi.fn() }))

vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generate }))
// A evidência da leitura é a real da lib (`nativeReadEvidence`); só as ferramentas do provedor são dublês.
vi.mock('@nandobfer/integracoes/ia/server', async (importOriginal) => ({ ...(await importOriginal<object>()), nativeWebTools: mocks.tools }))
vi.mock('@/lib/web-search/direct/reader', () => ({ readPagesDirect: mocks.direct }))

import { createNativeEngine } from '@/lib/web-search/native/engine'
import { createEngineChain } from '@/lib/web-search/chain'
import type { AiModelChoice } from '@/lib/ai/fallback'

const SEARCH = { id: 'openai.web_search' }
const READ = { id: 'anthropic.web_fetch_20250910' }
let modelo: AiModelChoice | null
const onUsage = vi.fn()
const engine = () => createNativeEngine({ companyId: 'c1', feature: 'garimpeiro', modelo: () => modelo, onUsage })
const query = { consulta: 'distribuidoras de bebidas em Campinas', quantidade: 2, maxCaracteres: 20 }

/** Resposta da geração com os passos (evidência do provedor) entregues a `onSteps`. */
function answer(result: Record<string, unknown>, steps: unknown[] = []) {
  return async (request: { onSteps?: (steps: unknown[]) => void }) => {
    if (result.ok) request.onSteps?.(steps)
    return result
  }
}
const fetched = (url: string, text: string) => ({ content: [{ type: 'tool-result', providerExecuted: true, output: { type: 'web_fetch_result', url, content: { source: { type: 'text', data: text } } } }] })
const googleRead = (url: string) => ({ content: [], providerMetadata: { google: { urlContextMetadata: { urlMetadata: [{ retrievedUrl: url, urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' }] } } } })

beforeEach(() => {
  vi.clearAllMocks()
  modelo = { provider: 'openai', model: 'gpt-5', variant: 'high' }
  mocks.tools.mockImplementation(async (provider: string) => (provider === 'openai' ? { busca: SEARCH, leitura: null } : provider === 'anthropic' || provider === 'gemini' ? { busca: SEARCH, leitura: READ } : { busca: null, leitura: null }))
  mocks.direct.mockImplementation(async ({ urls }: { urls: string[] }) => ({ ok: true, data: urls.map((url) => ({ url, titulo: 'A', texto: 'direto' })), durationMs: 1, motor: 'Leitura direta' }))
})

describe('busca do motor Nativo', () => {
  it('modelo com busca nativa: chamada separada no MESMO modelo da tentativa, sem reservas, e a fonte citada com o trecho', async () => {
    mocks.generate.mockImplementationOnce(
      answer({
        ok: true,
        text: '```json\n[{"titulo":"Bebidas Sul","url":"https://www.bebidassul.com.br/contato/","trecho":"Distribuidora em Campinas desde 1990"},{"titulo":"x","url":"javascript:1","trecho":""}]\n```',
        sources: [{ url: 'https://bebidassul.com.br/contato?utm_source=openai', titulo: 'Bebidas Sul' }],
      }),
    )
    const result = await engine().search(query)
    expect(result).toEqual({ ok: true, data: [{ titulo: 'Bebidas Sul', url: 'https://bebidassul.com.br/contato?utm_source=openai', texto: 'Distribuidora em Cam' }], durationMs: expect.any(Number), motor: 'Nativo' })
    const call = mocks.generate.mock.calls[0]![0]
    expect(call).toMatchObject({ provider: 'openai', model: 'gpt-5', variant: 'high', fallbacks: [], usage: { feature: 'garimpeiro', companyId: 'c1' }, onUsage })
    expect(call.tools).toEqual({ web: SEARCH })
  })

  it('página não citada no mesmo domínio e endereço inventado ficam de fora; a fonte citada vai sem o trecho gerado', async () => {
    mocks.generate.mockImplementationOnce(
      answer({
        ok: true,
        text: '[{"titulo":"Ficha","url":"https://diretorio.com.br/empresa/inexistente","trecho":"WhatsApp 11 98423-1706"},{"titulo":"Inventada","url":"https://inventada.com.br","trecho":"x"}]',
        sources: [{ url: 'https://diretorio.com.br', titulo: 'Diretório' }],
      }),
    )
    const result = await engine().search(query)
    expect(result.ok && result.data).toEqual([{ titulo: 'Diretório', url: 'https://diretorio.com.br', texto: '' }])
  })

  it('a página selecionada pelo modelo vem antes das fontes de contexto, mesmo citada depois do limite', async () => {
    mocks.generate.mockImplementationOnce(
      answer({
        ok: true,
        text: '[{"titulo":"Bebidas Sul","url":"https://bebidassul.com.br/contato","trecho":"WhatsApp"}]',
        sources: [
          { url: 'https://guia.com.br/bebidas', titulo: 'Guia' },
          { url: 'https://noticias.com.br/setor', titulo: 'Notícias' },
          { url: 'https://bebidassul.com.br/contato', titulo: 'Bebidas Sul' },
        ],
      }),
    )
    const result = await engine().search({ ...query, quantidade: 2 })
    expect(result.ok && result.data).toEqual([
      { titulo: 'Bebidas Sul', url: 'https://bebidassul.com.br/contato', texto: 'WhatsApp' },
      { titulo: 'Guia', url: 'https://guia.com.br/bebidas', texto: '' },
    ])
  })

  it('Gemini: citação por redirecionamento vai como a fonte original, sem atribuir a ela o trecho do modelo', async () => {
    mocks.generate.mockImplementationOnce(
      answer({
        ok: true,
        text: '[{"titulo":"Bebidas Sul","url":"https://bebidassul.com.br","trecho":"inventado"}]',
        sources: [{ url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', titulo: 'bebidassul.com.br' }],
      }),
    )
    const result = await engine().search(query)
    expect(result.ok && result.data).toEqual([{ titulo: 'bebidassul.com.br', url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', texto: '' }])
  })

  it('lê o modelo na hora de cada busca (o fallback de modelo pode trocar o provedor)', async () => {
    mocks.generate.mockImplementation(answer({ ok: true, text: '[]', sources: [{ url: 'https://a.com', titulo: null }] }))
    const native = engine()
    await native.search(query)
    modelo = { provider: 'gemini', model: 'gemini-3-pro', variant: null }
    await native.search(query)
    expect(mocks.generate.mock.calls.map((call) => call[0].provider)).toEqual(['openai', 'gemini'])
  })

  it('sem JSON com respaldo, usa as fontes da busca', async () => {
    mocks.generate.mockImplementationOnce(answer({ ok: true, text: 'Encontrei estas empresas.', sources: [{ url: 'https://a.com', titulo: 'A' }, { url: 'https://b.com', titulo: null }] }))
    expect(await engine().search(query)).toMatchObject({ ok: true, data: [{ titulo: 'A', url: 'https://a.com', texto: '' }, { titulo: 'https://b.com', url: 'https://b.com' }] })
  })

  it('provedor sem ferramenta: indisponível sem chamar a IA', async () => {
    modelo = { provider: 'deepseek', model: 'deepseek-chat' }
    expect(await engine().search(query)).toMatchObject({ ok: false, tipo: 'indisponivel' })
    expect(mocks.generate).not.toHaveBeenCalled()
  })

  it('API recusa a ferramenta ou o modelo não busca (nenhuma fonte): indisponível; cancelamento e falha passageira são erro', async () => {
    mocks.generate.mockResolvedValueOnce({ ok: false, error: 'tool not supported', failure: 'provider', transient: false })
    expect(await engine().search(query)).toMatchObject({ ok: false, tipo: 'indisponivel' })
    mocks.generate.mockImplementationOnce(answer({ ok: true, text: '[{"titulo":"Inventada","url":"https://inventada.com","trecho":""}]', sources: [] }))
    expect(await engine().search(query)).toMatchObject({ ok: false, tipo: 'indisponivel' })
    mocks.generate.mockResolvedValueOnce({ ok: false, error: 'abort', failure: 'aborted', transient: false })
    expect(await engine().search(query)).toMatchObject({ ok: false, tipo: 'erro' })
    mocks.generate.mockResolvedValueOnce({ ok: false, error: '503', failure: 'provider', transient: true })
    expect(await engine().search(query)).toMatchObject({ ok: false, tipo: 'erro' })
  })

  it('503 passageiro na lista: o Exa.ai atende essa busca e a seguinte volta ao Nativo na mesma tentativa', async () => {
    const exa = { search: vi.fn(async () => ({ ok: true as const, data: [], durationMs: 1 })), contents: vi.fn() }
    const native = engine()
    const list = createEngineChain(['nativo', 'exa'], { engineOf: (id) => (id === 'nativo' ? native : exa), isConfigured: async () => true })
    mocks.generate.mockResolvedValueOnce({ ok: false, error: '503', failure: 'provider', transient: true }).mockImplementationOnce(answer({ ok: true, text: '[]', sources: [{ url: 'https://a.com', titulo: 'A' }] }))
    expect(await list.search(query)).toMatchObject({ ok: true, motor: 'Exa.ai' })
    expect(await list.search(query)).toMatchObject({ ok: true, motor: 'Nativo' })
    expect(exa.search).toHaveBeenCalledTimes(1)
  })
})

describe('leitura do motor Nativo', () => {
  it('leitura comprovada pelo provedor: vale o texto literal devolvido por ele, não o escrito pelo modelo', async () => {
    modelo = { provider: 'anthropic', model: 'claude-sonnet-4-5' }
    mocks.generate.mockImplementationOnce(answer({ ok: true, text: '[{"url":"https://a.com","titulo":"A","texto":"WhatsApp +55 11 00000-0000"}]', sources: [] }, [fetched('https://a.com/', 'WhatsApp +55 11 99999-0000')]))
    expect(await engine().contents({ urls: ['https://a.com'] })).toMatchObject({ ok: true, motor: 'Nativo', data: [{ url: 'https://a.com', titulo: '', texto: 'WhatsApp +55 11 99999-0000' }] })
    expect(mocks.generate.mock.calls[0]![0].tools).toEqual({ web: READ })
    expect(mocks.direct).not.toHaveBeenCalled()
  })

  it('título gerado pelo modelo não acompanha o texto literal (não pode confirmar o WhatsApp)', async () => {
    modelo = { provider: 'anthropic', model: 'claude-sonnet-4-5' }
    mocks.generate.mockImplementationOnce(answer({ ok: true, text: '[{"url":"https://wa.me/5511984231706","titulo":"WhatsApp +55 11 98423-1706","texto":"x"}]', sources: [] }, [fetched('https://wa.me/5511984231706', 'Link inválido')]))
    const result = await engine().contents({ urls: ['https://wa.me/5511984231706'], literal: true })
    expect(result).toMatchObject({ ok: true, data: [{ titulo: '', texto: 'Link inválido' }] })
    expect(result.ok && result.data.map((page) => `${page.titulo} ${page.texto}`).join(' ')).not.toContain('98423')
  })

  it('Gemini (leitura comprovada sem texto): a transcrição do modelo sai marcada; com `literal`, vai para a leitura direta', async () => {
    modelo = { provider: 'gemini', model: 'gemini-3-pro' }
    const reply = answer({ ok: true, text: '[{"url":"https://a.com","titulo":"A","texto":"Contato da empresa"}]', sources: [] }, [googleRead('https://a.com')])
    mocks.generate.mockImplementationOnce(reply)
    expect(await engine().contents({ urls: ['https://a.com'] })).toMatchObject({ ok: true, data: [{ texto: 'Contato da empresa', transcrito: true }] })
    mocks.generate.mockImplementationOnce(reply)
    expect(await engine().contents({ urls: ['https://a.com'], literal: true })).toMatchObject({ ok: true, data: [{ texto: 'direto' }] })
  })

  it('texto do modelo SEM leitura comprovada não vale: a página vai para a leitura direta', async () => {
    modelo = { provider: 'anthropic', model: 'claude-sonnet-4-5' }
    mocks.generate.mockImplementationOnce(answer({ ok: true, text: '[{"url":"https://wa.me/5511999990000","titulo":"WhatsApp","texto":"WhatsApp +55 11 99999-0000"}]', sources: [] }))
    expect(await engine().contents({ urls: ['https://wa.me/5511999990000'] })).toMatchObject({ ok: true, data: [{ texto: 'direto' }] })
    expect(mocks.direct).toHaveBeenCalledWith(expect.objectContaining({ urls: ['https://wa.me/5511999990000'] }))
  })

  it('sem leitor nativo (OpenAI) ou com o leitor falhando: o servidor abre a página direto', async () => {
    expect(await engine().contents({ urls: ['https://a.com'] })).toMatchObject({ ok: true, motor: 'Nativo', data: [{ texto: 'direto' }] })
    expect(mocks.generate).not.toHaveBeenCalled()
    modelo = { provider: 'gemini', model: 'gemini-3-pro' }
    mocks.generate.mockResolvedValueOnce({ ok: false, error: 'x', failure: 'provider', transient: false })
    expect(await engine().contents({ urls: ['https://a.com'] })).toMatchObject({ ok: true, data: [{ texto: 'direto' }] })
    expect(mocks.direct).toHaveBeenCalledTimes(2)
  })
})
