import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getAuthEntry: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('@/lib/auth/server', () => ({ getAuthEntry: mocks.getAuthEntry }))
vi.mock('@/features/learning/components/student/LearningShell', () => ({ LearningShell: () => null }))
vi.mock('@/features/auth/components/AccessNotGranted', () => ({ AccessNotGranted: () => null }))

import LearningLayout from '@/app/(learning)/aprender/layout'
import { LearningShell } from '@/features/learning/components/student/LearningShell'
import { AccessNotGranted } from '@/features/auth/components/AccessNotGranted'

const children = 'conteúdo do Aprender'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('layout do Aprender (/aprender)', () => {
  it('sem sessão, vai para o login', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'signed-out' })
    await expect(LearningLayout({ children })).rejects.toThrow('NEXT_REDIRECT:/sign-in')
  })

  it('sessão sem perfil ativo mostra "Acesso não liberado" sem o shell nem as páginas', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'no-profile' })
    const element = (await LearningLayout({ children })) as { type: unknown; props: { children?: unknown } }
    expect(element.type).toBe(AccessNotGranted)
    expect(element.props.children).toBeUndefined()
  })

  it('qualquer usuário com perfil ativo abre o shell, sem exigir permissão', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'ok', ctx: { user: { nome: 'Ana' }, can: () => false } })
    const element = (await LearningLayout({ children })) as { type: unknown; props: { children?: unknown } }
    expect(element.type).toBe(LearningShell)
    expect(element.props.children).toBe(children)
  })
})
