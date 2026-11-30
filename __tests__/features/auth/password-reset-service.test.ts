import { beforeEach, describe, expect, it, vi } from 'vitest'

/** "Esqueci minha senha" (ZC-78): a leitura da disponibilidade repassa o módulo Autenticação e cai em indisponível na falha. */

const mocks = vi.hoisted(() => ({ settings: vi.fn(), error: vi.fn() }))

vi.mock('@/lib/integrations/runtime', () => ({}))
vi.mock('@nandobfer/integracoes/auth/server', () => ({ getPasswordResetPublicSettings: mocks.settings }))
vi.mock('@/lib/logger', () => ({ logger: { error: mocks.error, warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }))

import { getPasswordResetSettings } from '@/features/auth/services/password-reset-service'

beforeEach(() => vi.clearAllMocks())

describe('getPasswordResetSettings', () => {
  it('repassa a disponibilidade e os textos do módulo', async () => {
    const value = { available: true, reason: null, passwordMinLength: 8, texts: { requestTitle: 'Recuperar acesso' } }
    mocks.settings.mockResolvedValue(value)
    await expect(getPasswordResetSettings()).resolves.toBe(value)
  })

  it('falha ao ler cai em indisponível, com os textos de fábrica e o motivo no log', async () => {
    mocks.settings.mockImplementation(async () => {
      throw new Error('banco fora')
    })
    await expect(getPasswordResetSettings()).resolves.toMatchObject({ available: false, reason: 'disabled', passwordMinLength: 8, texts: { requestTitle: 'Esqueci minha senha' } })
    expect(mocks.error).toHaveBeenCalledWith({ err: expect.any(Error) }, expect.stringContaining('indisponível'))
  })
})
