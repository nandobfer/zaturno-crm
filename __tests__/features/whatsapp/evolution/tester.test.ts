import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Teste e disponibilidade do servidor do WhatsApp Web: o alcance é conferido pelo `fetchInstances` (rota local da
 * Evolution). O `GET /` da 2.3.8 consulta o WhatsApp Web a cada chamada e pode travar com o servidor no ar.
 */

const mocks = vi.hoisted(() => ({
  info: vi.fn(),
  fetchInstances: vi.fn(),
}))

vi.mock('@/lib/integrations/config', () => ({ getIntegrationConfig: async () => ({ serverUrl: 'https://evo.local', apiKey: 'CHAVE' }) }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/WhatsAppWebInstance', () => ({
  WhatsAppWebInstance: { find: () => ({ select: () => ({ lean: async () => [{ companyId: 'c1', evolutionName: 'zt_1' }] }) }) },
}))
vi.mock('@/features/whatsapp/evolution/server/client', () => ({
  evolution: { info: mocks.info, fetchInstances: mocks.fetchInstances },
  evolutionTarget: async () => ({ baseUrl: 'https://evo.local', apiKey: 'CHAVE' }),
  EvolutionError: class EvolutionError extends Error {
    constructor(message: string, readonly status: number | null, readonly code: string) {
      super(message)
    }
  },
}))

import { testEvolution, VERSION_TIMEOUT_MS } from '@/features/whatsapp/evolution/server/tester'
import { isWhatsAppWebAvailable, resetWhatsAppWebAvailability } from '@/features/whatsapp/evolution/server/availability'

const run = () => testEvolution({ emit: vi.fn(), signal: new AbortController().signal } as unknown as Parameters<typeof testEvolution>[0])
const unreachable = () => new Error('Evolution API fora do alcance. Confira a URL e tente novamente.')

beforeEach(() => {
  vi.clearAllMocks()
  resetWhatsAppWebAvailability()
  mocks.fetchInstances.mockResolvedValue([{ name: 'zt_1' }])
  mocks.info.mockResolvedValue({ version: '2.3.8' })
})

describe('teste da Evolution API', () => {
  it('passa com a versão quando o GET / responde', async () => {
    expect(await run()).toBe('Evolution API 2.3.8 e chave válida')
    expect(mocks.info).toHaveBeenCalledWith(expect.objectContaining({ timeoutMs: VERSION_TIMEOUT_MS }))
  })

  it('regressão: GET / travado não reprova o teste', async () => {
    mocks.info.mockRejectedValue(unreachable())
    expect(await run()).toBe('Evolution API no ar e chave válida')
  })

  it('reprova quando a rota local também não responde', async () => {
    mocks.fetchInstances.mockRejectedValue(unreachable())
    await expect(run()).rejects.toThrow('fora do alcance')
  })
})

describe('disponibilidade do servidor do WhatsApp Web', () => {
  it('regressão: fica disponível pelo fetchInstances mesmo com o GET / travado', async () => {
    mocks.info.mockRejectedValue(unreachable())
    expect(await isWhatsAppWebAvailable()).toBe(true)
    expect(mocks.info).not.toHaveBeenCalled()
    expect(mocks.fetchInstances).toHaveBeenCalledWith(expect.objectContaining({ timeoutMs: 5_000 }))
  })

  it('fica indisponível quando o fetchInstances falha', async () => {
    mocks.fetchInstances.mockRejectedValue(unreachable())
    expect(await isWhatsAppWebAvailable()).toBe(false)
  })
})
