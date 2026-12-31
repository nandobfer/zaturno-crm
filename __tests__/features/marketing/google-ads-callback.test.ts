import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { DomainError } from '@/lib/auth/company-route'

/** Retorno do Google (ZC-98): a empresa vem só da autorização guardada e o destino, só da origem configurada. */

const mocks = vi.hoisted(() => ({ consume: vi.fn(), finish: vi.fn(), company: vi.fn() }))
vi.mock('@/lib/auth/server', async (original) => ({ ...(await original<object>()), requireAuth: async () => ({ userId: 'u1' }), getAuthContext: async () => ({ userId: 'u1' }), requireCompany: mocks.company }))
vi.mock('@/lib/auth/route', () => ({ withAuthRoute: (handler: (input: object) => Promise<Response>) => (req: NextRequest) => handler({ req, auth: { userId: 'u1' } }) }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/marketing/google-ads/services/connection-service', () => ({ consumeState: mocks.consume, finishAuthorization: mocks.finish }))

import { GET } from '@/app/api/integrations/marketing/google-ads/callback/route'

const call = (query: string, cookie = 'zaturno_google_ads=sessao') => (GET as unknown as (req: NextRequest) => Promise<Response>)(new NextRequest(`https://host-forjado.test/api/integrations/marketing/google-ads/callback?${query}`, { headers: { cookie } }))
const target = (response: Response) => response.headers.get('location')

beforeEach(() => {
  vi.clearAllMocks()
  process.env.NEXT_PUBLIC_APP_URL = 'https://crm.test'
  mocks.consume.mockResolvedValue({ slug: 'acme' })
  mocks.company.mockResolvedValue({ companyId: 'c1', company: { slug: 'acme' } })
  mocks.finish.mockResolvedValue('conectado')
})

describe('retorno da autorização do Google', () => {
  it('conclui e volta à subaba pela origem configurada, nunca pelo Host', async () => {
    const response = await call('state=s&code=c&slug=outra')
    expect(target(response)).toBe('https://crm.test/acme/configuracoes/marketing/google-ads?google=conectado')
    expect(mocks.consume).toHaveBeenCalledWith({ state: 's', sessao: 'sessao', userId: 'u1' })
    expect(mocks.company).toHaveBeenCalledWith('acme')
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
  })

  it('sem o cookie do navegador ou com autorização já usada responde 400 sem trocar o código', async () => {
    expect((await call('state=s&code=c', '')).status).toBe(400)
    mocks.consume.mockResolvedValue(null)
    expect((await call('state=s&code=c')).status).toBe(400)
    expect(mocks.finish).not.toHaveBeenCalled()
  })

  it('quem perdeu o acesso à empresa recebe o 404 genérico', async () => {
    mocks.company.mockRejectedValue(new DomainError(404, 'Não encontrado'))
    await expect(call('state=s&code=c')).rejects.toMatchObject({ status: 404 })
    expect(mocks.finish).not.toHaveBeenCalled()
  })

  it('cancelamento e falha voltam com um código fixo, sem o texto do Google', async () => {
    expect(target(await call('state=s&error=access_denied'))).toMatch(/google=cancelado$/)
    mocks.finish.mockRejectedValue(new Error('segredo do Google'))
    expect(target(await call('state=s&code=c'))).toMatch(/google=erro$/)
  })
})
