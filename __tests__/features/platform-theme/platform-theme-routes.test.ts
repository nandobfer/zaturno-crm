import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  upload: vi.fn(),
  reset: vi.fn(),
  assetFile: vi.fn(),
  getFileObject: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/auth/server', async () => {
  const errors = await vi.importActual<typeof import('@/lib/auth/errors')>('@/lib/auth/errors')
  return { ...errors, getAuthContext: mocks.getAuthContext }
})
vi.mock('@/features/platform-theme/services/platform-theme-service', () => ({
  getPlatformThemeSettings: mocks.get,
  updatePlatformThemeColor: mocks.update,
  uploadPlatformAsset: mocks.upload,
  resetPlatformAsset: mocks.reset,
  getPlatformAssetFile: mocks.assetFile,
}))
vi.mock('@/lib/storage/s3', () => ({ getFileObject: mocks.getFileObject }))

import { GET, PATCH } from '@/features/integrations/routes/tema/settings/route'
import { DELETE, POST } from '@/features/integrations/routes/tema/assets/[asset]/route'
import { GET as GET_ASSET } from '@/app/api/platform-theme/assets/[asset]/route'

const ctx = (keys: string[]) => ({ userId: 'u1', authId: 'c1', can: (k: string) => keys.includes(k), canAny: () => false, isAdministrator: false })
const noParams = { params: Promise.resolve({}) }
const patch = (body: unknown) => PATCH(new NextRequest('http://crm.test/api/integrations/tema/settings', { method: 'PATCH', body: JSON.stringify(body) }), noParams)
const asset = (name: string) => ({ params: Promise.resolve({ asset: name }) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockResolvedValue({ primaria: null, version: 0, assets: {} })
  mocks.update.mockResolvedValue({ primaria: '#E53935', version: 1 })
})

describe('/api/integrations/tema', () => {
  it('ver exige integrations.tema.view; salvar a cor exige integrations.tema.edit', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx([]))
    expect((await GET(new NextRequest('http://crm.test/x'), noParams)).status).toBe(403)
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.tema.view']))
    expect((await GET(new NextRequest('http://crm.test/x'), noParams)).status).toBe(200)
    expect((await patch({ primaria: '#E53935', version: 0 })).status).toBe(403)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('salva a cor validada (maiúsculas); fora do formato ou campo desconhecido → 400 sem gravar', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.tema.view', 'integrations.tema.edit']))
    expect((await patch({ primaria: '#e53935', version: 0 })).status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith({ primaria: '#E53935', version: 0 }, expect.objectContaining({ userId: 'u1' }))
    mocks.update.mockClear()
    expect((await patch({ primaria: 'vermelho', version: 0 })).status).toBe(400)
    expect((await patch({ primaria: null, version: 0, extra: 1 })).status).toBe(400)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('arquivos: exige editar; arquivo desconhecido → 404; sem arquivo → 400', async () => {
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.tema.view']))
    expect((await DELETE(new NextRequest('http://crm.test/x', { method: 'DELETE' }), asset('logoNome'))).status).toBe(403)
    mocks.getAuthContext.mockResolvedValue(ctx(['integrations.tema.view', 'integrations.tema.edit']))
    expect((await DELETE(new NextRequest('http://crm.test/x', { method: 'DELETE' }), asset('qualquer'))).status).toBe(404)
    expect((await POST(new NextRequest('http://crm.test/x', { method: 'POST', body: new FormData() }), asset('logoNome'))).status).toBe(400)
    mocks.reset.mockResolvedValue({ primaria: null, version: 2, assets: {} })
    expect((await DELETE(new NextRequest('http://crm.test/x', { method: 'DELETE' }), asset('logoNome'))).status).toBe(200)
    expect(mocks.reset).toHaveBeenCalledWith('logoNome', expect.objectContaining({ userId: 'u1' }))
  })
})

describe('/api/platform-theme/assets (pública)', () => {
  const get = (name: string, query = '') => GET_ASSET(new NextRequest(`http://crm.test/api/platform-theme/assets/${name}${query}`), asset(name))

  it('sem envio: redireciona para o arquivo de fábrica, sem sessão', async () => {
    mocks.assetFile.mockResolvedValue(null)
    const res = await get('icone')
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe('http://crm.test/brand/zaturno-favicon-512.png')
    expect(mocks.getAuthContext).not.toHaveBeenCalled()
  })

  it('atrás do bind do container (0.0.0.0:4012): o redirecionamento vai para o host público', async () => {
    mocks.assetFile.mockResolvedValue(null)
    const req = new NextRequest('https://0.0.0.0:4012/api/platform-theme/assets/icone', { headers: { host: 'crm.zaturno.com', 'x-forwarded-proto': 'https' } })
    const res = await GET_ASSET(req, asset('icone'))
    expect(res.headers.get('location')).toBe('https://crm.zaturno.com/brand/zaturno-favicon-512.png')
  })

  it('enviado: serve o arquivo com o tipo; com ?v=, cache longo', async () => {
    mocks.assetFile.mockResolvedValue({ key: 'platform/brand/logoNome-1.png', contentType: 'image/png' })
    mocks.getFileObject.mockResolvedValue({ body: new Blob(['png']).stream(), contentType: 'image/png' })
    const res = await get('logoNome', '?v=1')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toContain('immutable')
    expect(await res.text()).toBe('png')
  })

  it('storage fora do ar: cai no de fábrica; nome desconhecido: 404', async () => {
    mocks.assetFile.mockResolvedValue({ key: 'k', contentType: 'image/png' })
    mocks.getFileObject.mockRejectedValue(new Error('s3 fora'))
    expect((await get('logoNome')).headers.get('location')).toBe('http://crm.test/brand/zaturno-logo-nome.webp')
    expect((await get('../etc')).status).toBe(404)
  })
})
