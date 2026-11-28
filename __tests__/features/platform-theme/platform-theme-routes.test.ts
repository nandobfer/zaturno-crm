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

import { GET as GET_ASSET } from '@/app/api/platform-theme/assets/[asset]/route'

const asset = (name: string) => ({ params: Promise.resolve({ asset: name }) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockResolvedValue({ primaria: null, version: 0, assets: {} })
  mocks.update.mockResolvedValue({ primaria: '#E53935', version: 1 })
})

// ZC-71: as rotas da integração Tema são do módulo `@nandobfer/integracoes/tema` (autorização em module-routes.test).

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
