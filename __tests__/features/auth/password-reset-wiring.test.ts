import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * "Esqueci minha senha" (ZC-78) e "Convite por e-mail"/"Confirmação de cadastro" (ZC-82): a ligação no CRM. O adaptador
 * `auth` da central registra as rotas públicas dos fluxos com a conta do CRM, e só com a URL pública configurada.
 */

const PASSWORD_RESET_ROUTES = ['auth/password-reset/request', 'auth/password-reset/verify', 'auth/password-reset/confirm']
const INVITE_ROUTES = ['auth/invite/verify', 'auth/invite/accept']

async function authAdapter() {
  vi.resetModules()
  const { CRM_SERVER_ADAPTERS } = await import('@/features/integrations/registry/server')
  return CRM_SERVER_ADAPTERS.find((adapter) => adapter.id === 'auth')!
}

afterEach(() => vi.unstubAllEnvs())

describe('adaptador "auth" do CRM', () => {
  it('registra as rotas públicas do "Esqueci minha senha" e do convite com a conta do CRM, e a situação dos e-mails', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://crm.exemplo.com')
    const adapter = await authAdapter()
    const routes = adapter.routes ?? []
    expect(routes.filter((route) => route.public).map((route) => route.path)).toEqual([...PASSWORD_RESET_ROUTES, ...INVITE_ROUTES])
    expect(routes.find((route) => route.path === 'auth/password-reset/smtp')).toMatchObject({ action: 'view' })
    // ZC-82: as abas "Convite por e-mail" e "Confirmação de cadastro" leem a situação (SMTP, marca, o que o app liga).
    expect(routes.find((route) => route.path === 'auth/emails/status')).toMatchObject({ action: 'view' })
  }, 60_000)

  it('produção sem NEXT_PUBLIC_APP_URL: nenhuma rota dos fluxos (recuperação, convite e confirmação indisponíveis)', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
    vi.stubEnv('VERCEL', '')
    const adapter = await authAdapter()
    const paths = (adapter.routes ?? []).map((route) => route.path)
    expect(paths.filter((path) => path.startsWith('auth/password-reset/') || path.startsWith('auth/invite/') || path.startsWith('auth/emails/'))).toEqual([])
  }, 60_000)
})
