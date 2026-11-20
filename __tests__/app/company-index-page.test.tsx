import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getCompanyContext: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
}))

vi.mock('next/navigation', () => ({ redirect: mocks.redirect, notFound: mocks.notFound }))
vi.mock('@/lib/auth/server', () => ({ getCompanyContext: mocks.getCompanyContext }))
vi.mock('@/features/layout/components/AccessDenied', () => ({ AccessDenied: () => null }))

import CompanyIndex from '@/app/[slug]/page'
import { AccessDenied } from '@/features/layout/components/AccessDenied'

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
const ctxWith = (...granted: string[]) => ({ company: { slug: 'acme' }, auth: { canAny: (keys: readonly string[]) => keys.some((key) => granted.includes(key)) } })

beforeEach(() => vi.clearAllMocks())

describe('raiz da empresa (/{slug})', () => {
  it('slug inexistente ou sem acesso: a 404 genérica', async () => {
    mocks.getCompanyContext.mockResolvedValue(null)
    await expect(CompanyIndex(params('nada'))).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('com dashboard.view, vai ao Dashboard', async () => {
    mocks.getCompanyContext.mockResolvedValue(ctxWith('dashboard.view'))
    await expect(CompanyIndex(params('acme'))).rejects.toThrow('NEXT_REDIRECT:/acme/dashboard')
  })

  it('regressão #225: sem dashboard.view, vai à primeira tela permitida', async () => {
    mocks.getCompanyContext.mockResolvedValue(ctxWith('conversations.view'))
    await expect(CompanyIndex(params('acme'))).rejects.toThrow('NEXT_REDIRECT:/acme/atendimento')
  })

  it('regressão #225: sem nenhuma tela, mostra o aviso aqui mesmo, sem redirecionar', async () => {
    mocks.getCompanyContext.mockResolvedValue(ctxWith())
    const element = (await CompanyIndex(params('acme'))) as { type: unknown }
    expect(mocks.redirect).not.toHaveBeenCalled()
    expect(element.type).toBe(AccessDenied)
  })
})
