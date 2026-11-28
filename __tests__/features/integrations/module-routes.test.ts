import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ auth: null as unknown, recordAudit: vi.fn(), signupGet: vi.fn(), signupUpdate: vi.fn(), themeDoc: vi.fn(), themeUpdate: vi.fn() }))

vi.mock('@/lib/auth/server', async (original) => {
  const real = await original<typeof import('@/lib/auth/server')>()
  const { AuthorizationError } = await import('@/lib/auth/errors')
  return {
    ...real,
    getAuthContext: async () => {
      if (!mocks.auth) throw new AuthorizationError(401, 'Não autenticado')
      return mocks.auth as never
    },
  }
})
vi.mock('@/lib/auth/company-setup', () => ({ assertCompanySetupDone: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/server', () => ({ pusher: { trigger: vi.fn() }, isPusherServerConfigured: () => false }))
vi.mock('@nandobfer/integracoes/mongoose', async () => {
  const { memoryPersistence } = await import('@nandobfer/integracoes/testing')
  return { mongoosePersistence: () => memoryPersistence() }
})
vi.mock('@/features/auth/services/signup-settings', () => ({ getSignupSettings: mocks.signupGet, updateSignupSettings: mocks.signupUpdate }))
vi.mock('@/lib/db/models/PlatformTheme', () => ({ PLATFORM_THEME_ID: 'global', PlatformTheme: { findById: () => ({ lean: () => mocks.themeDoc() }), updateOne: mocks.themeUpdate } }))

import { GET, PATCH, POST } from '@/app/api/integrations/[[...path]]/route'
import { buildAuthContext } from '@/lib/auth/context'
import { makeUser } from '../../helpers/auth'

/**
 * ZC-71: as rotas das integrações que vêm de módulos da biblioteca (Perfix, Tema, Termos…) são servidas pela central
 * nos caminhos de sempre, com a autorização do Perfix e as injeções do CRM (regras do perfil padrão, documento do tema).
 */

const call = (method: 'GET' | 'PATCH' | 'POST', path: string, body?: unknown) => {
  const handler = { GET, PATCH, POST }[method]
  const request = new Request(`http://crm/api/integrations/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } })
  return handler(request, { params: Promise.resolve({ path: path.split('/').filter(Boolean) }) })
}

function as(keys: string[]) {
  const base = buildAuthContext(makeUser([]))
  mocks.auth = { ...base, authId: 'auth-1', can: (key: string) => keys.includes(key) }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.signupGet.mockResolvedValue({ defaultRoleId: 'r1', version: 3, roleOptions: [{ id: 'r1', nome: 'Gestor' }], termosPublicados: true })
  mocks.signupUpdate.mockResolvedValue({ defaultRoleId: null, version: 4 })
  mocks.themeDoc.mockResolvedValue({ _id: 'global', primaria: '#2196F3', version: 2, assets: {} })
  mocks.themeUpdate.mockResolvedValue({ matchedCount: 1, upsertedCount: 0 })
})

describe('Perfix: perfil padrão dos novos usuários', () => {
  it('ver traz o perfil salvo antes (auth_settings) com os perfis válidos', async () => {
    as(['integrations.perfix.view'])
    const res = await call('GET', 'perfix/settings')
    expect(res.status).toBe(200)
    expect((await res.json()).data).toMatchObject({ defaultRoleId: 'r1', version: 3, roleOptions: [{ id: 'r1', nome: 'Gestor' }], closedReason: null })
  })

  it('trocar exige integrations.perfix.edit e passa pelas regras do CRM com quem age', async () => {
    as(['integrations.perfix.view'])
    expect((await call('PATCH', 'perfix/settings', { defaultRoleId: null, version: 3 })).status).toBe(403)
    expect(mocks.signupUpdate).not.toHaveBeenCalled()
    as(['integrations.perfix.view', 'integrations.perfix.edit'])
    expect((await call('PATCH', 'perfix/settings', { defaultRoleId: null, version: 3 })).status).toBe(200)
    expect(mocks.signupUpdate).toHaveBeenCalledWith({ defaultRoleId: null, version: 3 }, expect.objectContaining({ authId: 'auth-1' }))
  })

  it('recusa das regras do CRM (escalada de perfil) volta com o status e o código', async () => {
    as(['integrations.perfix.view', 'integrations.perfix.edit'])
    const { DomainError } = await import('@/lib/auth/company-route')
    mocks.signupUpdate.mockRejectedValueOnce(new DomainError(403, 'Você não pode escolher um perfil acima do seu', 'ROLE_ESCALATION'))
    const res = await call('PATCH', 'perfix/settings', { defaultRoleId: 'r9', version: 3 })
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('ROLE_ESCALATION')
  })
})

describe('Tema da plataforma', () => {
  it('ver exige integrations.tema.view; salvar a cor exige integrations.tema.edit', async () => {
    as([])
    expect((await call('GET', 'tema/settings')).status).toBe(404)
    as(['integrations.tema.view'])
    expect((await call('GET', 'tema/settings')).status).toBe(200)
    expect((await call('PATCH', 'tema/settings', { primaria: '#E53935', version: 2 })).status).toBe(403)
    expect(mocks.themeUpdate).not.toHaveBeenCalled()
  })

  it('cor fora do formato → 400 sem gravar; válida grava com versão otimista', async () => {
    as(['integrations.tema.view', 'integrations.tema.edit'])
    expect((await call('PATCH', 'tema/settings', { primaria: 'vermelho', version: 2 })).status).toBe(400)
    expect(mocks.themeUpdate).not.toHaveBeenCalled()
    expect((await call('PATCH', 'tema/settings', { primaria: '#e53935', version: 2 })).status).toBe(200)
    expect(mocks.themeUpdate).toHaveBeenCalledWith({ _id: 'global', version: 2 }, expect.objectContaining({ $inc: { version: 1 } }))
  })
})

describe('Termos e privacidade', () => {
  it('publicar exige integrations.termos.edit', async () => {
    as(['integrations.termos.view'])
    expect((await call('POST', 'termos/versions', { termosDeUso: 'a', politicaPrivacidade: 'b' })).status).toBe(403)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })
})
