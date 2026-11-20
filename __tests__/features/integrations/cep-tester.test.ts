import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  config: vi.fn(async () => ({ url: 'https://viacep.com.br/ws' }) as { url?: string }),
  fetch: vi.fn(),
}))

vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: mocks.config, getInternalBaseUrl: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/email/mailer', () => ({ verifyConnection: vi.fn() }))
vi.mock('@/lib/storage/s3', () => ({ checkBucket: vi.fn() }))
vi.mock('@/lib/pusher/server', () => ({ getRawPusherServer: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/CronJobState', () => ({ CronJobState: { find: vi.fn() } }))

import { INTEGRATION_TESTERS } from '@/features/integrations/testers/testers'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function run() {
  const lines: Array<[string, string]> = []
  const result = await INTEGRATION_TESTERS.cep({ emit: (level, message) => lines.push([level, message]), signal: new AbortController().signal })
  return { result, lines }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', mocks.fetch)
  mocks.config.mockResolvedValue({ url: 'https://viacep.com.br/ws' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('teste de conexão da Consulta de CEP', () => {
  it('passa quando o provedor reconhece o CEP da Praça da Sé', async () => {
    mocks.fetch.mockResolvedValue(json({ logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' }))

    const { result, lines } = await run()

    expect(result).toBe('Consulta de CEP respondendo')
    expect(String(mocks.fetch.mock.calls[0]![0])).toBe('https://viacep.com.br/ws/01001000/json/')
    expect(lines).toContainEqual(['success', 'CEP 01001000: São Paulo/SP'])
  })

  it('falha sem URL, sem chamar o provedor', async () => {
    mocks.config.mockResolvedValue({})
    await expect(run()).rejects.toThrow('URL da API de CEP não configurada')
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('falha com provedor fora ou que não reconhece o CEP', async () => {
    mocks.fetch.mockResolvedValue(json({}, 503))
    await expect(run()).rejects.toThrow('Provedor de CEP indisponível')

    mocks.fetch.mockResolvedValue(json({ erro: true }))
    await expect(run()).rejects.toThrow('formato do ViaCEP')
  })
})
