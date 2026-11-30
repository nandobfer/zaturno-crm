import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { buildAuthContext } from '@/lib/auth/context'
import { IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

/** Rotas dos guias (ZC-24): administração (view/edit) e a da pessoa (empresa pela URL, 404 genérica). */

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  company: vi.fn(),
  current: vi.fn(),
  opened: vi.fn(),
  guideWindow: vi.fn(),
  models: null as unknown as ReturnType<typeof import('../../helpers/guide-models').fakeGuideModels>,
}))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/auth/server', async (original) => ({ ...(await original<typeof import('@/lib/auth/server')>()), getAuthContext: mocks.getAuthContext, findActiveCompanyBySlug: mocks.company }))
// ZC-76: a administração é do módulo `/guias` da biblioteca, servida pela central (`/api/integrations/[[...path]]`).
vi.mock('@/lib/auth/company-setup', () => ({ assertCompanySetupDone: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/pusher/server', () => ({ pusher: { trigger: vi.fn() }, isPusherServerConfigured: () => false }))
vi.mock('@nandobfer/integracoes/mongoose', async () => {
  const { memoryPersistence } = await import('@nandobfer/integracoes/testing')
  return { mongoosePersistence: () => memoryPersistence() }
})
vi.mock('@/lib/db/models/Guide', () => ({
  get Guide() { return mocks.models.Guide },
  get GuideVersion() { return mocks.models.GuideVersion },
  get GuideView() { return mocks.models.GuideView },
}))
vi.mock('@/features/guides/services/guide-runtime-service', () => ({ getCurrentGuide: mocks.current, markGuideOpened: mocks.opened }))
vi.mock('@/features/guides/services/guide-window', () => ({ getGuideWindow: mocks.guideWindow }))
vi.mock('@/features/guides/services/guide-factory', () => ({ ensureFactoryGuides: async () => null }))

import { GET as current } from '@/app/api/guides/atual/route'
import { POST as opened } from '@/app/api/guides/[id]/aberto/route'
import { GET as guideWindow } from '@/app/api/guides/janela/route'
import { GET as centralGet, POST as centralPost } from '@/app/api/integrations/[[...path]]/route'
import { fakeGuideModels } from '../../helpers/guide-models'
import { AuthorizationError } from '@/lib/auth/errors'

const person = () => buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA, [IDS.branch1])]))
const admin = (keys: string[]) => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { permissoes: keys })] }))
const get = (url: string) => new NextRequest(`http://crm.test${url}`)
const send = (body: unknown) => new NextRequest('http://crm.test/x', { method: 'POST', body: JSON.stringify(body) })
const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) })
const central = (method: 'GET' | 'POST', path: string, body?: unknown) => {
  const request = new Request(`http://crm.test/api/integrations/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } })
  return (method === 'GET' ? centralGet : centralPost)(request, { params: Promise.resolve({ path: path.split('?')[0]!.split('/').filter(Boolean) }) })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.company.mockImplementation(async (slug: string) => (slug === 'acme' ? makeCompany(IDS.companyA) : slug === 'outra' ? makeCompany(IDS.companyB, { slug: 'outra' }) : null))
  mocks.current.mockResolvedValue({ guia: null, exibirAgora: false })
  mocks.opened.mockResolvedValue({ sessaoId: 's1' })
  mocks.models = fakeGuideModels()
  mocks.guideWindow.mockResolvedValue({ largura: 600, altura: 700 })
})

describe('/api/guides (pessoa logada, ZC-24)', () => {
  it('sem sessão: 401', async () => {
    mocks.getAuthContext.mockRejectedValue(new AuthorizationError(401))
    expect((await current(get('/api/guides/atual?caminho=/acme/dashboard'), params({}))).status).toBe(401)
  })

  it('guia da tela na empresa acessível; slug inexistente ou sem acesso → a mesma 404 genérica', async () => {
    mocks.getAuthContext.mockResolvedValue(person())
    expect((await current(get('/api/guides/atual?caminho=/acme/dashboard&slug=acme'), params({}))).status).toBe(200)
    expect(mocks.current).toHaveBeenCalledWith('/acme/dashboard', IDS.user)
    const missing = await current(get('/api/guides/atual?caminho=/nada/dashboard&slug=nada'), params({}))
    const denied = await current(get('/api/guides/atual?caminho=/outra/dashboard&slug=outra'), params({}))
    expect([missing.status, denied.status]).toEqual([404, 404])
    expect(await missing.json()).toEqual(await denied.json())
  })

  it('aberto: grava com a empresa resolvida no servidor; sem acesso → 404 sem gravar', async () => {
    mocks.getAuthContext.mockResolvedValue(person())
    expect((await opened(send({ versao: 1, slug: 'acme' }), params({ id: 'g1' }))).status).toBe(200)
    expect(mocks.opened).toHaveBeenCalledWith('g1', 1, IDS.user, IDS.companyA)
    mocks.opened.mockClear()
    expect((await opened(send({ versao: 1, slug: 'outra' }), params({ id: 'g1' }))).status).toBe(404)
    expect(mocks.opened).not.toHaveBeenCalled()
    // Fora de um CRM (/inicio): sem empresa.
    expect((await opened(send({ versao: 1 }), params({ id: 'g1' }))).status).toBe(200)
    expect(mocks.opened).toHaveBeenCalledWith('g1', 1, IDS.user, null)
  })

  it('janela: sem sessão → 401 sem ler a integração; logado → 200 com a largura e a altura da integração', async () => {
    mocks.getAuthContext.mockRejectedValue(new AuthorizationError(401))
    expect((await guideWindow(get('/api/guides/janela'), params({}))).status).toBe(401)
    expect(mocks.guideWindow).not.toHaveBeenCalled()
    mocks.getAuthContext.mockResolvedValue(person())
    const response = await guideWindow(get('/api/guides/janela'), params({}))
    expect(response.status).toBe(200)
    expect((await response.json()).data).toEqual({ largura: 600, altura: 700 })
  })
})

describe('/api/integrations/guides (administração, ZC-24; módulo da biblioteca desde a ZC-76)', () => {
  it('ver exige integrations.guides.view; criar e publicar exigem integrations.guides.edit', async () => {
    mocks.getAuthContext.mockResolvedValue(admin([]))
    expect((await central('GET', 'guides/guias')).status).toBe(404)
    mocks.getAuthContext.mockResolvedValue(admin(['integrations.guides.view']))
    expect((await central('GET', 'guides/guias')).status).toBe(200)
    expect((await central('POST', 'guides/guias', { rota: '/{empresa}/dashboard', titulo: 'Dashboard' })).status).toBe(403)
    expect((await central('POST', 'guides/guias/aaaaaaaaaaaaaaaaaaaaaaaa/versoes', { rev: 1, notas: '', reexibir: false })).status).toBe(403)
    expect(mocks.models.Guide.docs).toHaveLength(0)
  })

  it('tela fora do catálogo → 400; versão inválida → 400; inexistente → 404', async () => {
    mocks.getAuthContext.mockResolvedValue(admin(['integrations.guides.view', 'integrations.guides.edit']))
    expect((await central('POST', 'guides/guias', { rota: '/sign-in', titulo: 'Entrar' })).status).toBe(400)
    expect(mocks.models.Guide.docs).toHaveLength(0)
    expect((await central('GET', 'guides/guias/aaaaaaaaaaaaaaaaaaaaaaaa/versoes/abc')).status).toBe(400)
    expect((await central('GET', 'guides/guias/aaaaaaaaaaaaaaaaaaaaaaaa/versoes/9')).status).toBe(404)
  })

  it('com edição: cria o guia (201) pela mesma rota de sempre', async () => {
    mocks.getAuthContext.mockResolvedValue(admin(['integrations.guides.view', 'integrations.guides.edit']))
    const response = await central('POST', 'guides/guias', { rota: '/{empresa}/dashboard', titulo: 'Dashboard' })
    expect(response.status).toBe(201)
    expect(mocks.models.Guide.docs).toHaveLength(1)
  })
})
