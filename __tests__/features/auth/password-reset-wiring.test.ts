import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * "Esqueci minha senha" (ZC-78): a ligação no CRM. O adaptador `auth` da central registra as rotas públicas do fluxo
 * com a conta do CRM, e só com a URL pública configurada.
 */

const PUBLIC_ROUTES = ['auth/password-reset/request', 'auth/password-reset/verify', 'auth/password-reset/confirm']

async function authAdapter() {
  vi.resetModules()
  const { CRM_SERVER_ADAPTERS } = await import('@/features/integrations/registry/server')
  return CRM_SERVER_ADAPTERS.find((adapter) => adapter.id === 'auth')!
}

afterEach(() => vi.unstubAllEnvs())

describe('adaptador "auth" do CRM', () => {
  it('registra as rotas públicas do "Esqueci minha senha" com a conta do CRM', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://crm.exemplo.com')
    const adapter = await authAdapter()
    const routes = adapter.routes ?? []
    expect(routes.filter((route) => route.public).map((route) => route.path)).toEqual(PUBLIC_ROUTES)
    expect(routes.find((route) => route.path === 'auth/password-reset/smtp')).toMatchObject({ action: 'view' })
  }, 60_000)

  it('produção sem NEXT_PUBLIC_APP_URL: nenhuma rota do fluxo (recuperação indisponível)', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
    vi.stubEnv('VERCEL', '')
    const adapter = await authAdapter()
    expect((adapter.routes ?? []).filter((route) => route.path.startsWith('auth/password-reset/'))).toEqual([])
  }, 60_000)
})
