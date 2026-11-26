import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/** GET /api/ai/providers/{provider}/credits (ZC-44/ZC-53): saldo do Vercel AI Gateway somado entre as chaves, com permissão e erros próprios. */

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  credits: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/ai/vercel-gateway', () => ({ getVercelGatewayCreditsTotal: mocks.credits }))

import { GET } from '@/app/api/ai/providers/[provider]/credits/route'
import { AiProviderError } from '@/lib/ai/errors'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser } from '../../helpers/auth'

const caller = (permissoes: string[]) =>
  buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { _id: 'c'.repeat(24), posicao: 1, permissoes })] }))
const params = (provider: string) => ({ params: Promise.resolve({ provider }) })
const request = (provider: string) => new NextRequest(`http://localhost/api/ai/providers/${provider}/credits`)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
})

describe('créditos do provedor de IA', () => {
  it('Vercel AI Gateway: devolve saldo e total usado somados, com o resumo das chaves (soma parcial)', async () => {
    const total = { balance: 95.5, totalUsed: 4.5, keys: { total: 2, ok: 1, failures: [{ name: 'Time B', message: 'chave recusada' }] } }
    mocks.credits.mockResolvedValue(total)
    const res = await GET(request('vercel-gateway'), params('vercel-gateway'))
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual(total)
  })

  it('outro provedor (ou inexistente) responde 404 sem consultar nada', async () => {
    for (const provider of ['openai', 'nao-existe']) {
      const res = await GET(request(provider), params(provider))
      expect(res.status).toBe(404)
    }
    expect(mocks.credits).not.toHaveBeenCalled()
  })

  it('nenhuma chave respondeu: 502 com a mensagem acionável', async () => {
    mocks.credits.mockRejectedValue(new AiProviderError('Sem créditos no Vercel AI Gateway: recarregue a conta'))
    const res = await GET(request('vercel-gateway'), params('vercel-gateway'))
    expect(res.status).toBe(502)
    expect(await res.json()).toMatchObject({ code: 'AI_PROVIDER_ERROR' })
  })

  it('sem integrations.ai.view responde 403', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['clients.view']))
    const res = await GET(request('vercel-gateway'), params('vercel-gateway'))
    expect(res.status).toBe(403)
    expect(mocks.credits).not.toHaveBeenCalled()
  })
})
