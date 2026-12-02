import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import sharp from 'sharp'

/**
 * Logo dos e-mails da Autenticação (ZC-82): o logo com nome para fundo claro do Tema, em PNG (Gmail e Outlook bloqueiam
 * SVG), servido por uma rota pública; só o logo para fundo escuro enviado → sem logo (o e-mail mostra o nome).
 */

const mocks = vi.hoisted(() => ({ state: vi.fn(), asset: vi.fn(), buffer: vi.fn() }))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/storage/s3', () => ({ getFileBuffer: mocks.buffer }))
vi.mock('@/features/platform-theme/services/platform-theme-service', () => ({ getPlatformThemeState: mocks.state, getPlatformAssetFile: mocks.asset }))

import { clearEmailLogoMemo, emailLogoUrl, hasEmailLogo, renderEmailLogo } from '@/features/platform-theme/services/email-logo'
import { GET } from '@/app/api/platform-theme/email-logo/route'

const svg = (fill: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="200"><rect width="800" height="200" fill="${fill}"/></svg>`)
const isPng = (data: Buffer) => data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))

beforeEach(() => {
  vi.clearAllMocks()
  clearEmailLogoMemo()
})

describe('qual logo vai no e-mail', () => {
  it('fundo claro enviado → ele; só o principal → nenhum; nada → o de fábrica', () => {
    expect(hasEmailLogo({ logoNomeClaro: 'v1' })).toBe(true)
    expect(hasEmailLogo({ logoNome: 'v1' })).toBe(false)
    expect(hasEmailLogo({})).toBe(true)
    expect(emailLogoUrl('https://crm.x', { logoNomeClaro: 'v 1' })).toBe('https://crm.x/api/platform-theme/email-logo?v=v%201')
    expect(emailLogoUrl('https://crm.x', { logoNome: 'v1' })).toBeNull()
  })

  it('PNG de até 400 px a partir do logo para fundo claro enviado', async () => {
    mocks.asset.mockResolvedValue({ key: 'platform/logo-claro.svg' })
    mocks.buffer.mockResolvedValue(svg('#111111'))
    const png = (await renderEmailLogo({ primaria: null, versions: { logoNomeClaro: 'v1' } } as never))!
    expect(isPng(png)).toBe(true)
    expect((await sharp(png).metadata()).width).toBe(400)
    expect(mocks.buffer).toHaveBeenCalledWith('platform/logo-claro.svg')
  })
})

describe('GET /api/platform-theme/email-logo (pública)', () => {
  it('sem logo para fundo claro → 404', async () => {
    mocks.state.mockResolvedValue({ primaria: null, versions: { logoNome: 'v1' } })
    expect((await GET(new NextRequest('http://x/api/platform-theme/email-logo'))).status).toBe(404)
  })

  it('com logo → PNG; com `?v=` fica em cache por um ano', async () => {
    mocks.state.mockResolvedValue({ primaria: null, versions: { logoNomeClaro: 'v2' } })
    mocks.asset.mockResolvedValue({ key: 'k' })
    mocks.buffer.mockResolvedValue(svg('#222222'))
    const res = await GET(new NextRequest('http://x/api/platform-theme/email-logo?v=v2'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toContain('immutable')
    expect(isPng(Buffer.from(await res.arrayBuffer()))).toBe(true)
  })
})
