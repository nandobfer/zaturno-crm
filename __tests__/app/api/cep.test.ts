import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ getAuthContext: vi.fn(), fetch: vi.fn() }))
const store = vi.hoisted(() => ({ loadStoredIntegration: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
// A central lê as configurações do catálogo e as filhas dinâmicas (provedores customizados, ZC-75): o mock tem as duas.
vi.mock('@/lib/integrations/store', () => ({ loadStoredIntegration: store.loadStoredIntegration, loadStoredIntegrations: vi.fn(async () => new Map()), invalidateStoredIntegrations: vi.fn() }))
// A central de integrações (que a leitura da URL do CEP alcança) importa `logger` do mesmo módulo: o mock precisa dele.
vi.mock('@/lib/logger', () => ({
  logApiError: vi.fn(),
  loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}))

import { GET } from '@/app/api/cep/[cep]/route'
import { lookupCep } from '@/lib/cep'
import { buildAuthContext } from '@/lib/auth/context'
import { AuthorizationError } from '@/lib/auth/errors'
import { makeUser } from '../../helpers/auth'

const req = (cep: string) => new NextRequest(`http://x/api/cep/${cep}`)
const params = (cep: string) => ({ params: Promise.resolve({ cep }) })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', mocks.fetch)
  vi.stubEnv('CEP_API_URL', 'https://viacep.com.br/ws/')
  store.loadStoredIntegration.mockResolvedValue(null)
  mocks.getAuthContext.mockResolvedValue(buildAuthContext(makeUser([])))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('consulta de CEP', () => {
  it('devolve logradouro, bairro, cidade e UF do ViaCEP', async () => {
    mocks.fetch.mockResolvedValue(json({ cep: '01310-100', logradouro: 'Avenida Paulista', bairro: 'Bela Vista', localidade: 'São Paulo', uf: 'SP' }))
    const res = await GET(req('01310-100'), params('01310-100'))
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ cep: '01310100', logradouro: 'Avenida Paulista', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' })
    expect(String(mocks.fetch.mock.calls[0]![0])).toBe('https://viacep.com.br/ws/01310100/json/')
  })

  it('CEP inexistente → 404; CEP incompleto → 400 sem consultar', async () => {
    mocks.fetch.mockResolvedValue(json({ erro: 'true' }))
    expect((await GET(req('99999999'), params('99999999'))).status).toBe(404)

    mocks.fetch.mockClear()
    const res = await GET(req('1234'), params('1234'))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('CEP inválido: informe os 8 dígitos')
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('provedor fora ou lento → 502 com mensagem para preencher à mão', async () => {
    mocks.fetch.mockRejectedValue(new Error('timeout'))
    await expect(lookupCep('01310100')).rejects.toMatchObject({ status: 502, code: 'CEP_UNAVAILABLE' })
    mocks.fetch.mockResolvedValue(json({}, 503))
    const res = await GET(req('01310100'), params('01310100'))
    expect(res.status).toBe(502)
    expect((await res.json()).error).toContain('Preencha o endereço manualmente')
  })

  it('sem CEP_API_URL a busca fica desligada (503) e pede o preenchimento manual, sem consultar', async () => {
    vi.stubEnv('CEP_API_URL', '')
    const res = await GET(req('01310100'), params('01310100'))
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ code: 'CEP_NOT_CONFIGURED', error: 'Busca de CEP não configurada. Preencha o endereço manualmente.' })
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('URL cadastrada em Integrações vale sobre o .env; campo salvo vazio desliga a busca', async () => {
    const stored = (url: string) => ({ integrationId: 'cep', environment: 'externo', debugMode: false, publicValues: { url }, secretValues: {} })
    store.loadStoredIntegration.mockResolvedValue(stored('https://cep.exemplo.com.br/ws'))
    mocks.fetch.mockResolvedValue(json({ logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' }))
    expect((await GET(req('01001000'), params('01001000'))).status).toBe(200)
    expect(String(mocks.fetch.mock.calls[0]![0])).toBe('https://cep.exemplo.com.br/ws/01001000/json/')

    mocks.fetch.mockClear()
    store.loadStoredIntegration.mockResolvedValue(stored(''))
    expect((await GET(req('01001000'), params('01001000'))).status).toBe(503)
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('exige usuário autenticado', async () => {
    mocks.getAuthContext.mockRejectedValue(new AuthorizationError(401))
    expect((await GET(req('01310100'), params('01310100'))).status).toBe(401)
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
})
