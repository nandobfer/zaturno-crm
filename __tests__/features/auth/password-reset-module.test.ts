import { compare } from 'bcryptjs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** "Esqueci minha senha" (ZC-78): as injeções do CRM no módulo Autenticação (conta = perfil, bcrypt e sessões). */

const mocks = vi.hoisted(() => ({ findOne: vi.fn(), updateOne: vi.fn(), warn: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { warn: mocks.warn, info: vi.fn(), error: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/db/models/User', () => ({
  User: { findOne: (...args: unknown[]) => ({ select: () => ({ lean: () => mocks.findOne(...args) }) }), updateOne: mocks.updateOne },
}))

import { passwordResetAccounts, passwordResetModuleOptions } from '@/features/auth/services/password-reset-module'

const profile = { _id: 'p1', authId: 'p1', nome: 'Ana', email: 'ana@x.com', ativo: true, senhaHash: 'hash-antigo' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findOne.mockResolvedValue(profile)
  mocks.updateOne.mockResolvedValue({ matchedCount: 1 })
})
afterEach(() => vi.unstubAllEnvs())

describe('conta do CRM no "Esqueci minha senha"', () => {
  it('acha pelo e-mail normalizado; id é o authId e o inativo vem marcado', async () => {
    await expect(passwordResetAccounts.findByEmail(' ANA@x.com ')).resolves.toEqual({ id: 'p1', email: 'ana@x.com', name: 'Ana', active: true })
    expect(mocks.findOne).toHaveBeenCalledWith({ email: 'ana@x.com' })
    mocks.findOne.mockResolvedValue({ ...profile, ativo: false })
    await expect(passwordResetAccounts.findByEmail('ana@x.com')).resolves.toMatchObject({ active: false })
    mocks.findOne.mockResolvedValue(null)
    await expect(passwordResetAccounts.findByEmail('nao@x.com')).resolves.toBeNull()
  })

  it('grava o bcrypt em senhaHash e, com encerrar as sessões, sobe a sessionVersion', async () => {
    await expect(passwordResetAccounts.setPassword('p1', 'nova-senha-1', { endSessions: true })).resolves.toEqual({ hadPassword: true })
    expect(mocks.findOne).toHaveBeenCalledWith({ authId: 'p1', ativo: { $ne: false } })
    const [filter, update] = mocks.updateOne.mock.calls[0]
    expect(filter).toEqual({ _id: 'p1', ativo: { $ne: false } })
    expect(update.$inc).toEqual({ sessionVersion: 1 })
    expect(update.$set.senhaHash).not.toBe('nova-senha-1')
    expect(await compare('nova-senha-1', update.$set.senhaHash)).toBe(true)
  })

  it('sem encerrar as sessões, a sessionVersion fica; perfil só do Google (sem senha) passa a ter senha', async () => {
    mocks.findOne.mockResolvedValue({ ...profile, senhaHash: null })
    await expect(passwordResetAccounts.setPassword('p1', 'nova-senha-1', { endSessions: false })).resolves.toEqual({ hadPassword: false })
    expect(mocks.updateOne.mock.calls[0][1].$inc).toBeUndefined()
  })

  it('conta inexistente ou desativada no meio do caminho: null (o link não vale)', async () => {
    mocks.findOne.mockResolvedValue(null)
    await expect(passwordResetAccounts.setPassword('p1', 'nova-senha-1', { endSessions: true })).resolves.toBeNull()
    expect(mocks.updateOne).not.toHaveBeenCalled()
    mocks.findOne.mockResolvedValue(profile)
    mocks.updateOne.mockResolvedValue({ matchedCount: 0 })
    await expect(passwordResetAccounts.setPassword('p1', 'nova-senha-1', { endSessions: true })).resolves.toBeNull()
  })

  it('o link aponta para NEXT_PUBLIC_APP_URL (nunca para o Host da requisição), com o mínimo de senha do CRM', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://crm.exemplo.com/')
    const options = passwordResetModuleOptions()!
    expect(options.resetUrl('abc_-1')).toBe('https://crm.exemplo.com/reset-password?token=abc_-1')
    expect(options.passwordMinLength).toBe(8)
    expect(options.auditEntity).toBe('Usuario')
    expect(mocks.warn).not.toHaveBeenCalled()
  })

  it('produção sem NEXT_PUBLIC_APP_URL: sem opções (recuperação indisponível) e aviso no log, nunca link para localhost', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', '')
    vi.stubEnv('VERCEL', '')
    expect(passwordResetModuleOptions()).toBeNull()
    expect(mocks.warn).toHaveBeenCalledWith(expect.anything(), expect.stringContaining('NEXT_PUBLIC_APP_URL'))
  })

  it('desenvolvimento sem NEXT_PUBLIC_APP_URL: o link aponta para o servidor local', () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', '')
    vi.stubEnv('VERCEL', '')
    expect(passwordResetModuleOptions()!.resetUrl('t')).toBe('http://localhost:3000/reset-password?token=t')
  })
})
