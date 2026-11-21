import { beforeEach, describe, expect, it, vi } from 'vitest'

/** "Meu perfil" (#298): aberto a todo usuário logado e livre da troca obrigatória (é nele que a troca acontece). */

const mocks = vi.hoisted(() => ({
  getAuthEntry: vi.fn(),
  listUserCompanies: vi.fn(async () => []),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('@/lib/auth/server', () => ({ getAuthEntry: mocks.getAuthEntry }))
vi.mock('@/features/users/services/me-service', () => ({ listUserCompanies: mocks.listUserCompanies }))
vi.mock('@/features/layout/components/GlobalShell', () => ({ GlobalShell: () => null }))
vi.mock('@/features/auth/components/AccessNotGranted', () => ({ AccessNotGranted: () => null }))

import ProfileLayout from '@/app/(profile)/perfil/layout'
import { GlobalShell } from '@/features/layout/components/GlobalShell'
import { AccessNotGranted } from '@/features/auth/components/AccessNotGranted'

const children = 'conteúdo do perfil'

beforeEach(() => vi.clearAllMocks())

describe('layout do Meu perfil (/perfil)', () => {
  it('sem sessão, vai para o login', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'signed-out' })
    await expect(ProfileLayout({ children })).rejects.toThrow('NEXT_REDIRECT:/sign-in')
  })

  it('sessão sem perfil ativo mostra "Acesso não liberado"', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'no-profile' })
    expect(((await ProfileLayout({ children })) as { type: unknown }).type).toBe(AccessNotGranted)
  })

  it('logado abre o perfil no GlobalShell (área hub), sem exigir permissão', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'ok', ctx: { user: { nome: 'Ana' }, can: () => false } })
    const element = (await ProfileLayout({ children })) as { type: unknown; props: { children: unknown } }
    expect(element.type).toBe(GlobalShell)
    expect((element.props as { area?: string }).area).toBe('hub')
    expect(element.props.children).toBe(children)
    expect(mocks.redirect).not.toHaveBeenCalled()
  })
})
