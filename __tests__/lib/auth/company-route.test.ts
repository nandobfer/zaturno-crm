import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn() }))

import { DomainError, withCompanyRoute } from '@/lib/auth/company-route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const req = () => new NextRequest('http://x/api/acme/leads')
const params = (slug = 'acme') => ({ params: Promise.resolve({ slug }) })

beforeEach(() => vi.clearAllMocks())

describe('withCompanyRoute', () => {
  it('slug inexistente ou sem acesso → 404 genérica, sem executar o handler', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    const handler = vi.fn()
    const res = await withCompanyRoute(handler, { permission: 'funnel.view' })(req(), params('nao-existe'))
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ success: false, error: 'Não encontrado' })
    expect(handler).not.toHaveBeenCalled()
  })

  it('sem sessão → 401', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(401))
    expect((await withCompanyRoute(vi.fn())(req(), params())).status).toBe(401)
  })

  it('empresa acessível mas sem a permissão → 403 (depois da empresa)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const handler = vi.fn()
    const res = await withCompanyRoute(handler, { permission: 'campaigns.approve' })(req(), params())
    expect(res.status).toBe(403)
    expect(handler).not.toHaveBeenCalled()
  })

  it('com acesso e permissão, entrega o contexto (companyId vem da empresa resolvida)', async () => {
    const ctx = companyCtx(['vendedor'])
    mocks.requireCompany.mockResolvedValue(ctx)
    const res = await withCompanyRoute(async ({ ctx: received }) => Response.json({ companyId: received.companyId }), {
      permission: 'funnel.view',
    })(req(), params())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ companyId: ctx.companyId })
  })

  it('traduz DomainError e esconde erros inesperados em 500 pt-BR', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const conflict = await withCompanyRoute(async () => {
      throw new DomainError(409, 'Já existe')
    })(req(), params())
    expect(conflict.status).toBe(409)
    const boom = await withCompanyRoute(async () => {
      throw new Error('stack interno')
    })(req(), params())
    expect(boom.status).toBe(500)
    expect((await boom.json()).error).toBe('Erro interno. Tente novamente.')
  })
})
