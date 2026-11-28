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
  list: vi.fn(),
  create: vi.fn(),
  version: vi.fn(),
  publish: vi.fn(),
  guideWindow: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/auth/server', async () => {
  const errors = await vi.importActual<typeof import('@/lib/auth/errors')>('@/lib/auth/errors')
  return { ...errors, getAuthContext: mocks.getAuthContext, findActiveCompanyBySlug: mocks.company }
})
vi.mock('@/features/guides/services/guide-runtime-service', () => ({ getCurrentGuide: mocks.current, markGuideOpened: mocks.opened }))
vi.mock('@/features/guides/services/guide-window', () => ({ getGuideWindow: mocks.guideWindow }))
vi.mock('@/features/guides/services/guide-factory', () => ({ ensureFactoryGuides: async () => null }))
vi.mock('@/features/guides/services/guide-service', () => ({ listGuides: mocks.list, createGuide: mocks.create, getGuideVersion: mocks.version, publishGuide: mocks.publish }))

import { GET as current } from '@/app/api/guides/atual/route'
import { POST as opened } from '@/app/api/guides/[id]/aberto/route'
import { GET as guideWindow } from '@/app/api/guides/janela/route'
import { GET as list, POST as create } from '@/features/integrations/routes/guides/guias/route'
import { GET as version } from '@/features/integrations/routes/guides/guias/[id]/versoes/[versao]/route'
import { POST as publish } from '@/features/integrations/routes/guides/guias/[id]/versoes/route'
import { AuthorizationError } from '@/lib/auth/errors'

const person = () => buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA, [IDS.branch1])]))
const admin = (keys: string[]) => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { permissoes: keys })] }))
const get = (url: string) => new NextRequest(`http://crm.test${url}`)
const send = (body: unknown) => new NextRequest('http://crm.test/x', { method: 'POST', body: JSON.stringify(body) })
const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.company.mockImplementation(async (slug: string) => (slug === 'acme' ? makeCompany(IDS.companyA) : slug === 'outra' ? makeCompany(IDS.companyB, { slug: 'outra' }) : null))
  mocks.current.mockResolvedValue({ guia: null, exibirAgora: false })
  mocks.opened.mockResolvedValue({ sessaoId: 's1' })
  mocks.list.mockResolvedValue([])
  mocks.publish.mockResolvedValue({ versao: 1, rev: 2 })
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

describe('/api/integrations/guides (administração, ZC-24)', () => {
  it('ver exige integrations.guides.view; criar e publicar exigem integrations.guides.edit', async () => {
    mocks.getAuthContext.mockResolvedValue(admin([]))
    expect((await list(get('/api/integrations/guides/guias'), params({}))).status).toBe(403)
    mocks.getAuthContext.mockResolvedValue(admin(['integrations.guides.view']))
    expect((await list(get('/api/integrations/guides/guias'), params({}))).status).toBe(200)
    expect((await create(send({ rota: '/{empresa}/dashboard', titulo: 'Dashboard' }), params({}))).status).toBe(403)
    expect((await publish(send({ rev: 1, notas: '', reexibir: false }), params({ id: 'g1' }))).status).toBe(403)
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('tela fora do catálogo → 400; versão inválida → 400; inexistente → 404', async () => {
    mocks.getAuthContext.mockResolvedValue(admin(['integrations.guides.view', 'integrations.guides.edit']))
    expect((await create(send({ rota: '/sign-in', titulo: 'Entrar' }), params({}))).status).toBe(400)
    expect(mocks.create).not.toHaveBeenCalled()
    expect((await version(get('/x'), params({ id: 'g1', versao: 'abc' }))).status).toBe(400)
    mocks.version.mockResolvedValue(null)
    expect((await version(get('/x'), params({ id: 'g1', versao: '9' }))).status).toBe(404)
  })
})
