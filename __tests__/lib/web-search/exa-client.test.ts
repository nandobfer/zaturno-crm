import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const config = vi.hoisted(() => ({ apiKey: 'exa-key' as string | undefined }))

// ZC-71: o cliente HTTP e a chave são do módulo `@nandobfer/integracoes/exa`; a central fica em memória.
vi.mock('@/lib/integrations/runtime', () => ({}))

import { exaServer } from '@nandobfer/integracoes/exa/server'
import { exaEngine } from '@/lib/web-search/exa/client'
import { startModuleRuntime } from '../../helpers/module-runtime'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('adaptador do Exa.ai (contrato neutro de busca)', () => {
  const fetchMock = vi.fn()
  beforeEach(async () => {
    await startModuleRuntime({ adapters: [exaServer({ userAgent: 'zaturno-crm' })], values: { exa: () => ({ apiKey: config.apiKey }) } })
    config.apiKey = 'exa-key'
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('busca com a chave no cabeçalho e devolve resultados neutros com o custo', async () => {
    fetchMock.mockResolvedValue(json(200, { results: [{ title: 'Agência X', url: 'https://x.com.br', text: ' Somos uma agência ' }], costDollars: { total: 0.005 } }))
    const out = await exaEngine.search({ consulta: 'agências de marketing', quantidade: 5 })
    expect(out).toMatchObject({ ok: true, custoUsd: 0.005, data: [{ titulo: 'Agência X', url: 'https://x.com.br', texto: 'Somos uma agência' }] })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.exa.ai/search')
    expect(new Headers(init.headers).get('x-api-key')).toBe('exa-key')
    // A identidade enviada é a do CRM (injetada no módulo).
    expect(new Headers(init.headers).get('user-agent')).toBe('zaturno-crm')
    expect(JSON.parse(init.body)).toMatchObject({ query: 'agências de marketing', numResults: 5 })
  })

  it('sem chave não chama o provedor e devolve falha (o turno fica sem resultado, sem lançar)', async () => {
    config.apiKey = undefined
    expect(await exaEngine.search({ consulta: 'x', quantidade: 1 })).toMatchObject({ ok: false })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('HTTP 5xx e falha de rede viram { ok: false } sem lançar', async () => {
    fetchMock.mockResolvedValueOnce(json(502, {}))
    expect(await exaEngine.search({ consulta: 'x', quantidade: 1 })).toMatchObject({ ok: false, error: 'O Exa.ai respondeu HTTP 502' })
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect(await exaEngine.contents({ urls: ['https://a.com'] })).toMatchObject({ ok: false })
  })

  it('conteúdo marca a página que não abriu, mantendo a ordem pedida', async () => {
    fetchMock.mockResolvedValue(
      json(200, { results: [{ url: 'https://wa.me/5511999998888', title: 'WhatsApp', text: 'Chat on WhatsApp with +55 11 99999-8888' }], statuses: [{ id: 'https://b.com', status: 'error', error: { tag: 'CRAWL_NOT_FOUND' } }] }),
    )
    const out = await exaEngine.contents({ urls: ['https://b.com', 'https://wa.me/5511999998888'] })
    expect(out.ok && out.data).toEqual([
      { url: 'https://b.com', titulo: 'https://b.com', texto: '', erro: 'CRAWL_NOT_FOUND' },
      { url: 'https://wa.me/5511999998888', titulo: 'WhatsApp', texto: 'Chat on WhatsApp with +55 11 99999-8888' },
    ])
  })
})
