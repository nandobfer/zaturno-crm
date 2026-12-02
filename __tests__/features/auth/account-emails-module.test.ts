import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * "Convite por e-mail" e "Confirmação de cadastro" (ZC-82): as injeções do CRM no módulo Autenticação (conta = perfil,
 * links pelo `NEXT_PUBLIC_APP_URL` e a marca do Tema nos e-mails).
 */

const mocks = vi.hoisted(() => ({ findOne: vi.fn(), warn: vi.fn(), theme: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { warn: mocks.warn, info: vi.fn(), error: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/db/models/User', () => ({
  User: { findOne: (...args: unknown[]) => ({ select: () => ({ lean: () => mocks.findOne(...args) }) }), updateOne: vi.fn() },
}))
vi.mock('@/features/platform-theme/services/platform-theme-service', () => ({ getPlatformThemeState: mocks.theme }))

import { authEmailsOptions, inviteAccounts, inviteModuleOptions, signupEmailModuleOptions } from '@/features/auth/services/account-emails-module'
import { passwordResetAccounts } from '@/features/auth/services/password-reset-module'
import { DEFAULT_PLATFORM_PRIMARY } from '@/lib/platform-theme/derive'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.theme.mockResolvedValue({ primaria: null, versions: {} })
})
afterEach(() => vi.unstubAllEnvs())

describe('conta do CRM no convite por e-mail', () => {
  it('acha pelo authId; o inativo vem marcado; inexistente é null', async () => {
    mocks.findOne.mockResolvedValue({ authId: 'p1', nome: 'Ana', email: 'ana@x.com', ativo: true })
    await expect(inviteAccounts.findById('p1')).resolves.toEqual({ id: 'p1', email: 'ana@x.com', name: 'Ana', active: true })
    expect(mocks.findOne).toHaveBeenCalledWith({ authId: 'p1' })
    mocks.findOne.mockResolvedValue({ authId: 'p1', nome: 'Ana', email: 'ana@x.com', ativo: false })
    await expect(inviteAccounts.findById('p1')).resolves.toMatchObject({ active: false })
    mocks.findOne.mockResolvedValue(null)
    await expect(inviteAccounts.findById('p2')).resolves.toBeNull()
  })

  it('definir a senha pelo convite é a mesma gravação do "Esqueci minha senha" (bcrypt no perfil)', () => {
    expect(inviteAccounts.setPassword).toBe(passwordResetAccounts.setPassword)
  })
})

describe('links e marca dos e-mails', () => {
  it('o convite aponta para /accept-invite e a confirmação para /sign-in, ambos no NEXT_PUBLIC_APP_URL', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://crm.exemplo.com/')
    const invite = inviteModuleOptions()!
    expect(invite.inviteUrl('abc_-1')).toBe('https://crm.exemplo.com/accept-invite?token=abc_-1')
    expect(invite).toMatchObject({ passwordMinLength: 8, auditEntity: 'Usuario' })
    expect(signupEmailModuleOptions()).toEqual({ signInUrl: 'https://crm.exemplo.com/sign-in', auditEntity: 'Usuario' })
    expect(mocks.warn).not.toHaveBeenCalled()
  })

  it('produção sem NEXT_PUBLIC_APP_URL: convite e confirmação indisponíveis, com aviso no log (nunca link para localhost)', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', '')
    vi.stubEnv('VERCEL', '')
    expect(inviteModuleOptions()).toBeNull()
    expect(signupEmailModuleOptions()).toBeNull()
    expect(mocks.warn).toHaveBeenCalledWith(expect.anything(), expect.stringContaining('NEXT_PUBLIC_APP_URL'))
  })

  it('marca: nome do app, a primária do Tema (ou a de fábrica) e o logo PNG para fundo claro', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://crm.exemplo.com')
    const options = authEmailsOptions()
    expect(options.appName).toBe('Zaturno CRM')
    expect(await options.brand!()).toEqual({ appName: 'Zaturno CRM', primaryColor: DEFAULT_PLATFORM_PRIMARY, logoUrl: 'https://crm.exemplo.com/api/platform-theme/email-logo?v=fabrica' })
    mocks.theme.mockResolvedValue({ primaria: '#603e4b', versions: { logoNomeClaro: '2026-12-01T00:00:00.000Z' } })
    expect(await options.brand!()).toMatchObject({ primaryColor: '#603E4B', logoUrl: 'https://crm.exemplo.com/api/platform-theme/email-logo?v=2026-12-01T00%3A00%3A00.000Z' })
    // Só o logo claro (para fundo escuro) enviado: no e-mail branco ficaria invisível — sai o nome, sem logo.
    mocks.theme.mockResolvedValue({ primaria: null, versions: { logoNome: '2026-12-01T00:00:00.000Z' } })
    expect((await options.brand!()).logoUrl).toBeNull()
  })
})
