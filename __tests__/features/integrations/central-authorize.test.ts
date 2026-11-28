import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ auth: null as unknown, recordAudit: vi.fn(), labels: vi.fn() }))

// Sessão do CRM: o contexto de quem age (perfil relido a cada requisição).
vi.mock('@/lib/auth/server', async (original) => {
  const real = await original<typeof import('@/lib/auth/server')>()
  const { AuthorizationError } = await import('@/lib/auth/errors')
  const current = async () => {
    if (!mocks.auth) throw new AuthorizationError(401, 'Não autenticado')
    return mocks.auth as never
  }
  return {
    ...real,
    getAuthContext: current,
    requireAnyPermission: async (keys: string[]) => {
      const ctx = (await current()) as { can: (key: string) => boolean }
      if (!keys.some((key) => ctx.can(key))) throw new AuthorizationError(403, 'Acesso restrito: permissão insuficiente')
      return ctx
    },
  }
})
vi.mock('@/lib/auth/company-setup', () => ({ assertCompanySetupDone: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/server', () => ({ pusher: { trigger: vi.fn() }, isPusherServerConfigured: () => false }))
// Persistência da central em memória (configurações vêm de `@/lib/integrations/store`, vazio no setup).
vi.mock('@nandobfer/integracoes/mongoose', async () => {
  const { memoryPersistence } = await import('@nandobfer/integracoes/testing')
  return { mongoosePersistence: () => memoryPersistence() }
})

// Rótulos da aba Memórias do Engramind: a regra de acesso é a real; os nomes do banco são simulados.
vi.mock('@/features/engramind/server/app-universe', async (original) => ({
  ...(await original<typeof import('@/features/engramind/server/app-universe')>()),
  labelsForChannels: mocks.labels,
}))

import { GET, PATCH, POST } from '@/app/api/integrations/[[...path]]/route'
import { buildAuthContext } from '@/lib/auth/context'
import { makeUser } from '../../helpers/auth'

/**
 * ZC-71: a central da biblioteca no CRM autoriza pelo Perfix. Lista filtrada pelo que a pessoa vê, detalhe 404 para
 * quem não vê, capabilities calculadas no servidor, edição e revelação de campo privado só com `edit`.
 */

const call = (method: 'GET' | 'PATCH' | 'POST', path: string, body?: unknown) => {
  const handler = { GET, PATCH, POST }[method]
  const request = new Request(`http://crm/api/integrations/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } })
  return handler(request, { params: Promise.resolve({ path: path.split('/').filter(Boolean) }) })
}

/** Usuário com um cargo que concede só estas chaves. */
function as(keys: string[]) {
  const base = buildAuthContext(makeUser([]))
  mocks.auth = { ...base, authId: 'auth-1', can: (key: string) => keys.includes(key) }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('SMTP_PASS', 'senha-do-env')
})

describe('central de integrações do CRM — autorização pelo Perfix', () => {
  it('sem sessão: 401', async () => {
    mocks.auth = null
    expect((await call('GET', '')).status).toBe(401)
  })

  it('a lista só traz as integrações que a pessoa pode ver', async () => {
    as(['integrations.smtp.view', 'integrations.perfix.view'])
    const res = await call('GET', '')
    expect(res.status).toBe(200)
    const ids = ((await res.json()).data as Array<{ id: string }>).map((item) => item.id)
    expect(ids.sort()).toEqual(['perfix', 'smtp'])
  })

  it('sem ver nenhuma integração, a lista é recusada (403)', async () => {
    as([])
    expect((await call('GET', '')).status).toBe(403)
  })

  it('detalhe de integração que a pessoa não vê responde 404 (a tela mostra a página genérica)', async () => {
    as(['integrations.smtp.view'])
    expect((await call('GET', 'pusher')).status).toBe(404)
  })

  it('só visualizar: capabilities sem editar nem revelar; PATCH e revelar são recusados (403)', async () => {
    as(['integrations.smtp.view'])
    const detail = (await (await call('GET', 'smtp')).json()).data
    expect(detail.capabilities).toMatchObject({ edit: false, reveal: false, test: true, logs: true })
    expect((await call('PATCH', 'smtp', { publicValues: { host: 'smtp.novo' } })).status).toBe(403)
    expect((await call('POST', 'smtp/secrets/password/reveal')).status).toBe(403)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('com editar: revela também o valor vindo do .env (D5), sem cache e com auditoria sem o valor', async () => {
    as(['integrations.smtp.view', 'integrations.smtp.edit'])
    const res = await call('POST', 'smtp/secrets/password/reveal')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('no-store')
    expect((await res.json()).data).toEqual({ value: 'senha-do-env', source: 'env' })
    expect(mocks.recordAudit).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(mocks.recordAudit.mock.calls[0])).not.toContain('senha-do-env')
    expect(mocks.recordAudit.mock.calls[0]![0]).toMatchObject({ acao: 'REVELAR_SEGREDO', entidadeId: 'smtp', authId: 'auth-1' })
  })
})

describe('aba Memórias do Engramind — rótulos da rede do app', () => {
  it('quem vê o Engramind, a IA e todas as empresas recebe os rótulos legíveis', async () => {
    as(['integrations.engramind.view', 'integrations.ai.view'])
    ;(mocks.auth as { companyAccess: string }).companyAccess = 'all'
    // Conexão pelo ambiente; o Engramind (lista de canais do token de app) responde pelo `fetch`.
    vi.stubEnv('ENGRAMIND_BASE_URL', 'https://engramind.test')
    vi.stubEnv('ENGRAMIND_APP_TOKEN', 'eng.tk_app.x')
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ channels: [{ slug: 'zaturno/vendedor/global' }], next_cursor: null }), { headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    mocks.labels.mockResolvedValue({ 'zaturno/vendedor/global': { prefix: 'Agente · ', title: 'Global', hint: '' } })
    const res = await call('GET', 'engramind/universo-rotulos')
    vi.unstubAllGlobals()
    expect(res.status).toBe(200)
    expect(mocks.labels).toHaveBeenCalledWith(['zaturno/vendedor/global'])
    expect((await res.json()).data['zaturno/vendedor/global'].title).toBe('Global')
  })

  it('token do app recusado pelo Engramind: erro com status e mensagem legível, nunca rede vazia', async () => {
    as(['integrations.engramind.view', 'integrations.ai.view'])
    ;(mocks.auth as { companyAccess: string }).companyAccess = 'all'
    vi.stubEnv('ENGRAMIND_BASE_URL', 'https://engramind.test')
    vi.stubEnv('ENGRAMIND_APP_TOKEN', 'eng.tk_app.revogado')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'AUTH_INVALID', message: 'invalid token' } }), { status: 401, headers: { 'content-type': 'application/json' } })))
    const res = await call('GET', 'engramind/universo-rotulos')
    vi.unstubAllGlobals()
    const body = await res.json()
    expect(res.status).toBe(409)
    expect(body.success).toBe(false)
    expect(body.code).toBe('ENGRAMIND_AUTH_INVALID')
    expect(body.error).toContain('O Engramind recusou o token do app')
    expect(body.error).not.toContain('invalid token')
    expect(body.data).toBeUndefined()
    expect(mocks.labels).not.toHaveBeenCalled()
  })

  it('perfil restrito a empresas recebe 403 com o motivo, sem ler o Engramind', async () => {
    as(['integrations.engramind.view', 'integrations.ai.view'])
    ;(mocks.auth as { companyAccess: string }).companyAccess = 'linked'
    const res = await call('GET', 'engramind/universo-rotulos')
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('ENGRAMIND_MEMORIES_FORBIDDEN')
    expect(mocks.labels).not.toHaveBeenCalled()
  })

  it('sem ver o Engramind, a rota nem existe para a pessoa (404)', async () => {
    as(['integrations.ai.view'])
    expect((await call('GET', 'engramind/universo-rotulos')).status).toBe(404)
  })
})
