import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  list: vi.fn(async () => ({ keys: [], usingEnvKey: false })),
  create: vi.fn(async () => ({ keys: [], usingEnvKey: false })),
  update: vi.fn(async () => ({ keys: [], usingEnvKey: false })),
  select: vi.fn(async () => ({ keys: [], usingEnvKey: false })),
  remove: vi.fn(async () => ({ keys: [], usingEnvKey: false })),
}))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/ai/server/api-keys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/ai/server/api-keys')>()),
  listAiApiKeys: mocks.list,
  createAiApiKey: mocks.create,
  updateAiApiKey: mocks.update,
  setAiApiKeySelected: mocks.select,
  removeAiApiKey: mocks.remove,
}))

import { GET, POST } from '@/app/api/ai/providers/[provider]/keys/route'
import { DELETE, PATCH } from '@/app/api/ai/providers/[provider]/keys/[keyId]/route'
import { PATCH as SELECTION } from '@/app/api/ai/providers/[provider]/keys/[keyId]/selection/route'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser } from '../../helpers/auth'

const caller = (permissoes: string[]) => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { _id: 'c'.repeat(24), posicao: 1, permissoes })] }))
const url = (provider: string, rest = '') => `http://x/api/ai/providers/${provider}/keys${rest}`
const json = (method: string, target: string, body: unknown) => new NextRequest(target, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) })
const KEY = 'key_aaaaaaaaaaaaaaaaaa'

beforeEach(() => vi.clearAllMocks())

describe('rotas do chaveiro dos provedores de IA', () => {
  it('quem só vê a IA lista as chaves, mas não altera (403)', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view']))
    expect((await GET(new NextRequest(url('openai')), params({ provider: 'openai' }))).status).toBe(200)
    expect((await POST(json('POST', url('openai'), { name: 'A', secret: 's' }), params({ provider: 'openai' }))).status).toBe(403)
    expect((await PATCH(json('PATCH', url('openai', `/${KEY}`), { name: 'B' }), params({ provider: 'openai', keyId: KEY }))).status).toBe(403)
    expect((await SELECTION(json('PATCH', url('openai', `/${KEY}/selection`), { selected: true }), params({ provider: 'openai', keyId: KEY }))).status).toBe(403)
    expect(mocks.select).not.toHaveBeenCalled()
    expect((await DELETE(new NextRequest(url('openai', `/${KEY}`), { method: 'DELETE' }), params({ provider: 'openai', keyId: KEY }))).status).toBe(403)
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('sem integrations.ai.view responde 403 também na leitura', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.view']))
    expect((await GET(new NextRequest(url('openai')), params({ provider: 'openai' }))).status).toBe(403)
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('com integrations.ai.edit: valida o corpo em pt-BR e repassa ao serviço', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view', 'integrations.ai.edit']))
    const invalid = await POST(json('POST', url('openai'), { name: '', secret: '' }), params({ provider: 'openai' }))
    expect(invalid.status).toBe(400)
    expect(JSON.stringify(await invalid.json())).toContain('Informe um nome para a chave')
    expect((await POST(json('POST', url('openai'), { name: 'Principal', secret: 'sk' }), params({ provider: 'openai' }))).status).toBe(200)
    expect(mocks.create).toHaveBeenCalledWith('openai', { name: 'Principal', secret: 'sk' }, expect.anything())
    expect((await PATCH(json('PATCH', url('openai', `/${KEY}`), {}), params({ provider: 'openai', keyId: KEY }))).status).toBe(400)
    const noFlag = await SELECTION(json('PATCH', url('openai', `/${KEY}/selection`), {}), params({ provider: 'openai', keyId: KEY }))
    expect(noFlag.status).toBe(400)
    expect(JSON.stringify(await noFlag.json())).toContain('Informe se a chave fica em uso')
    expect((await SELECTION(json('PATCH', url('openai', `/${KEY}/selection`), { selected: false }), params({ provider: 'openai', keyId: KEY }))).status).toBe(200)
    expect(mocks.select).toHaveBeenCalledWith('openai', KEY, { selected: false }, expect.anything())
  })

  it('provedor fora da lista padrão (ex.: opencode) responde 404', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.ai.view', 'integrations.ai.edit']))
    expect((await GET(new NextRequest(url('opencode')), params({ provider: 'opencode' }))).status).toBe(404)
    expect(mocks.list).not.toHaveBeenCalled()
  })
})
