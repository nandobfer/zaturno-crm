import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getAuthEntry: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('@/lib/auth/server', () => ({ getAuthEntry: mocks.getAuthEntry }))
vi.mock('@/features/layout/components/AdminShell', () => ({ AdminShell: () => null }))
vi.mock('@/features/auth/components/AccessNotGranted', () => ({ AccessNotGranted: () => null }))

import AdminLayout from '@/app/(admin)/administracao/layout'
import { AdminShell } from '@/features/layout/components/AdminShell'
import { AccessNotGranted } from '@/features/auth/components/AccessNotGranted'

const children = 'conteúdo da administração'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('layout da administração (/administracao)', () => {
  it('sem sessão, vai para o login', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'signed-out' })
    await expect(AdminLayout({ children })).rejects.toThrow('NEXT_REDIRECT:/sign-in')
  })

  it('regressão: sessão sem perfil ativo mostra "Acesso não liberado" sem o shell nem as páginas', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'no-profile' })
    const element = (await AdminLayout({ children })) as { type: unknown; props: { children?: unknown } }
    expect(mocks.redirect).not.toHaveBeenCalled()
    expect(element.type).toBe(AccessNotGranted)
    expect(element.props.children).toBeUndefined()
  })

  it('com perfil ativo, mostra o shell com as páginas', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'ok', ctx: { user: { nome: 'Ana' } } })
    const element = (await AdminLayout({ children })) as { type: unknown; props: { children?: unknown } }
    expect(element.type).toBe(AdminShell)
    expect(element.props.children).toBe(children)
  })
})
