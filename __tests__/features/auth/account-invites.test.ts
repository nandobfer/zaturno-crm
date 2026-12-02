import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Convite por e-mail e confirmação de cadastro (ZC-82) nos fluxos do CRM: o envio é do módulo Autenticação (testado na
 * biblioteca); aqui, a leitura da disponibilidade, o resultado para a tela e os envios em segundo plano.
 */

const mocks = vi.hoisted(() => ({
  configured: true,
  signupConfigured: true,
  availability: vi.fn(),
  sendInvite: vi.fn(),
  sendSignup: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/lib/integrations/runtime', () => ({}))
vi.mock('@/lib/logger', () => ({ logger: { warn: mocks.warn, error: mocks.error, info: vi.fn() }, loggerFor: () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() }) }))
vi.mock('@nandobfer/integracoes/auth/server', () => ({
  isInviteConfigured: () => mocks.configured,
  isSignupEmailConfigured: () => mocks.signupConfigured,
  getInviteAvailability: mocks.availability,
  inviteUnavailableMessage: (reason: string) => `motivo:${reason}`,
  sendInvite: mocks.sendInvite,
  sendSignupConfirmation: mocks.sendSignup,
}))

import { INVITE_NOT_CONFIGURED_MESSAGE, inviteAccount, inviteAccountsInBackground, inviteAvailability, notifyAccountCreated, notifyAccountsCreatedInBackground } from '@/features/auth/services/account-invites'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.configured = true
  mocks.signupConfigured = true
  mocks.availability.mockResolvedValue({ available: true, reason: null })
  mocks.sendInvite.mockResolvedValue({ sent: true })
  mocks.sendSignup.mockResolvedValue({ sent: true })
})

describe('disponibilidade do convite', () => {
  it('disponível; indisponível com o motivo legível da biblioteca; app sem URL pública; falha de leitura', async () => {
    await expect(inviteAvailability()).resolves.toEqual({ disponivel: true, motivo: null })
    mocks.availability.mockResolvedValue({ available: false, reason: 'smtp-missing' })
    await expect(inviteAvailability()).resolves.toEqual({ disponivel: false, motivo: 'motivo:smtp-missing' })
    mocks.configured = false
    await expect(inviteAvailability()).resolves.toEqual({ disponivel: false, motivo: INVITE_NOT_CONFIGURED_MESSAGE })
    mocks.configured = true
    mocks.availability.mockRejectedValue(new Error('mongo fora'))
    await expect(inviteAvailability()).resolves.toMatchObject({ disponivel: false })
  })
})

describe('envio do convite', () => {
  it('envia em nome de quem convida; falha vira `{ enviado: false, motivo }` e nunca lança', async () => {
    await expect(inviteAccount('acc1', { userId: 'u1', nome: 'Ana' })).resolves.toEqual({ enviado: true, motivo: null })
    expect(mocks.sendInvite).toHaveBeenCalledWith({ accountId: 'acc1', invitedBy: 'u1', invitedByName: 'Ana' })
    mocks.sendInvite.mockResolvedValue({ sent: false, reason: 'SMTP recusou' })
    await expect(inviteAccount('acc1', { userId: 'u1' })).resolves.toEqual({ enviado: false, motivo: 'SMTP recusou' })
    mocks.sendInvite.mockRejectedValue(new Error('boom'))
    await expect(inviteAccount('acc1', { userId: 'u1' })).resolves.toMatchObject({ enviado: false })
    mocks.configured = false
    await expect(inviteAccount('acc1', { userId: 'u1' })).resolves.toEqual({ enviado: false, motivo: INVITE_NOT_CONFIGURED_MESSAGE })
  })

  it('lote em segundo plano: todos recebem, poucos por vez, e a falha de um não para os outros', async () => {
    let running = 0
    let peak = 0
    mocks.sendInvite.mockImplementation(async ({ accountId }: { accountId: string }) => {
      running++
      peak = Math.max(peak, running)
      await new Promise((resolve) => setTimeout(resolve, 1))
      running--
      return accountId === 'a2' ? { sent: false, reason: 'SMTP recusou' } : { sent: true }
    })
    await inviteAccountsInBackground(['a1', 'a2', 'a3', 'a4', 'a5'], { userId: 'u1' })
    expect(mocks.sendInvite.mock.calls.map(([input]) => (input as { accountId: string }).accountId).sort()).toEqual(['a1', 'a2', 'a3', 'a4', 'a5'])
    expect(peak).toBeLessThanOrEqual(3)
    expect(mocks.warn).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'a2', motivo: 'SMTP recusou' }), expect.any(String))
  })
})

describe('confirmação de cadastro', () => {
  it('envia com os dados da conta; falha ou app sem a confirmação não lança', async () => {
    await notifyAccountCreated({ accountId: 'acc1', nome: 'Ana', email: 'ana@x.com', actorId: 'admin' })
    expect(mocks.sendSignup).toHaveBeenCalledWith({ accountId: 'acc1', name: 'Ana', email: 'ana@x.com', actorId: 'admin' })
    mocks.sendSignup.mockRejectedValue(new Error('boom'))
    await expect(notifyAccountCreated({ accountId: 'acc1', nome: 'Ana', email: 'ana@x.com' })).resolves.toBeUndefined()
    expect(mocks.error).toHaveBeenCalled()
    mocks.signupConfigured = false
    mocks.sendSignup.mockClear()
    await notifyAccountCreated({ accountId: 'acc1', nome: 'Ana', email: 'ana@x.com' })
    expect(mocks.sendSignup).not.toHaveBeenCalled()
  })

  it('lote com senha temporária: todas as confirmações saem, no máximo 3 por vez, e a falha de uma não para as outras', async () => {
    let running = 0
    let peak = 0
    mocks.sendSignup.mockImplementation(async ({ accountId }: { accountId: string }) => {
      running++
      peak = Math.max(peak, running)
      await new Promise((resolve) => setTimeout(resolve, 1))
      running--
      if (accountId === 'a2') throw new Error('SMTP fora')
      return { sent: true }
    })
    const contas = Array.from({ length: 10 }, (_, index) => ({ accountId: `a${index}`, nome: `P${index}`, email: `p${index}@x.com`, actorId: 'u1' }))
    await notifyAccountsCreatedInBackground(contas)
    expect(mocks.sendSignup).toHaveBeenCalledTimes(10)
    expect(peak).toBeLessThanOrEqual(3)
  })
})
