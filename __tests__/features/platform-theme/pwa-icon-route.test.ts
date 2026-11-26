import sharp from 'sharp'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Ícones do app instalável (ZC-49), com o sharp de verdade: tamanhos, maskable com o fundo continuado até o canto,
 * ícone enviado no Tema (inclusive SVG) e queda para o de fábrica quando o enviado falha.
 */

const mocks = vi.hoisted(() => ({
  state: { primaria: null as string | null, versions: {} as Record<string, string> },
  stored: null as { key: string; contentType: string } | null,
  getFileBuffer: vi.fn(),
  warn: vi.fn(),
}))
vi.mock('@/features/platform-theme/services/platform-theme-service', () => ({
  getPlatformThemeState: async () => mocks.state,
  getPlatformAssetFile: async () => mocks.stored,
}))
vi.mock('@/lib/storage/s3', () => ({ getFileBuffer: mocks.getFileBuffer }))
vi.mock('@/lib/logger', () => {
  const log = { info: vi.fn(), warn: mocks.warn, error: vi.fn() }
  return { logger: log, loggerFor: () => log }
})

import { GET } from '@/app/api/platform-theme/pwa-icon/[variant]/route'
import { clearPwaIconMemo } from '@/features/platform-theme/services/pwa-icon'

const call = (variant: string, query = '?v=x') => GET(new NextRequest(`http://crm.test/api/platform-theme/pwa-icon/${variant}${query}`), { params: Promise.resolve({ variant }) })

async function png(res: Response) {
  const data = Buffer.from(await res.arrayBuffer())
  const image = sharp(data)
  const meta = await image.metadata()
  const { data: raw, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const pixel = (x: number, y: number) => Array.from(raw.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 3))
  return { meta, pixel }
}

const solid = (size: number, color: { r: number; g: number; b: number }) => sharp({ create: { width: size, height: size, channels: 3, background: color } }).png().toBuffer()

beforeEach(() => {
  mocks.state = { primaria: null, versions: {} }
  mocks.stored = null
  mocks.getFileBuffer.mockReset()
  mocks.warn.mockClear()
  clearPwaIconMemo()
})

describe('GET /api/platform-theme/pwa-icon/{variante}', () => {
  it('de fábrica: PNG nos tamanhos de cada variante', async () => {
    for (const [variant, size] of [['192', 192], ['512', 512], ['apple-180', 180]] as const) {
      const res = await call(variant)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toBe('image/png')
      const { meta } = await png(res)
      expect([meta.format, meta.width, meta.height]).toEqual(['png', size, size])
    }
  })

  it('maskable de fábrica: 512 × 512 com o fundo escuro do ícone continuado até o canto', async () => {
    const { meta, pixel } = await png(await call('maskable-512'))
    expect([meta.width, meta.height]).toEqual([512, 512])
    for (const channel of pixel(0, 0)) expect(channel).toBeLessThan(40)
  })

  it('ícone enviado no Tema: gera a partir dele, e o maskable continua a borda do enviado', async () => {
    mocks.state = { primaria: '#2196F3', versions: { icone: 'v1' } }
    mocks.stored = { key: 'platform/brand/icone-1.png', contentType: 'image/png' }
    mocks.getFileBuffer.mockResolvedValue(await solid(300, { r: 255, g: 0, b: 0 }))

    const regular = await png(await call('192'))
    expect([regular.meta.width, regular.meta.height]).toEqual([192, 192])
    const maskable = await png(await call('maskable-512'))
    expect([maskable.meta.width, maskable.meta.height]).toEqual([512, 512])
    expect(maskable.pixel(0, 0)).toEqual([255, 0, 0])
    expect(mocks.getFileBuffer).toHaveBeenCalledWith('platform/brand/icone-1.png')
  })

  it('SVG enviado vira PNG (o iOS não aceita SVG no ícone)', async () => {
    mocks.state = { primaria: null, versions: { icone: 'v1' } }
    mocks.stored = { key: 'platform/brand/icone-1.svg', contentType: 'image/svg+xml' }
    mocks.getFileBuffer.mockResolvedValue(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#00ff00"/></svg>'))
    const { meta, pixel } = await png(await call('apple-180'))
    expect([meta.format, meta.width, meta.height]).toEqual(['png', 180, 180])
    expect(pixel(90, 90)).toEqual([0, 255, 0])
  })

  it('enviado fora do storage: o de fábrica, com 200 e aviso no log', async () => {
    mocks.state = { primaria: null, versions: { icone: 'v1' } }
    mocks.stored = { key: 'platform/brand/icone-1.png', contentType: 'image/png' }
    mocks.getFileBuffer.mockRejectedValue(new Error('NoSuchKey'))
    const res = await call('512')
    expect(res.status).toBe(200)
    expect((await png(res)).meta.width).toBe(512)
    expect(mocks.warn).toHaveBeenCalled()
  })

  it('gera uma vez por (tema, variante): pedidos repetidos, até com query nova, não leem o storage de novo', async () => {
    mocks.state = { primaria: null, versions: { icone: 'v1' } }
    mocks.stored = { key: 'platform/brand/icone-1.png', contentType: 'image/png' }
    mocks.getFileBuffer.mockResolvedValue(await solid(64, { r: 255, g: 0, b: 0 }))
    const first = Buffer.from(await (await call('512', '?v=a')).arrayBuffer())
    const again = Buffer.from(await (await call('512', '?x=1')).arrayBuffer())
    expect(again.equals(first)).toBe(true)
    expect(mocks.getFileBuffer).toHaveBeenCalledTimes(1)
    // Outra variante ou outra cor: gera de novo.
    await call('192')
    mocks.state = { primaria: '#2196F3', versions: { icone: 'v1' } }
    await call('512')
    expect(mocks.getFileBuffer).toHaveBeenCalledTimes(3)
  })

  it('enviado ilegível não fica guardado: o próximo pedido tenta o enviado de novo', async () => {
    mocks.state = { primaria: null, versions: { icone: 'v1' } }
    mocks.stored = { key: 'platform/brand/icone-1.png', contentType: 'image/png' }
    mocks.getFileBuffer.mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(await solid(64, { r: 255, g: 0, b: 0 }))
    await call('maskable-512')
    const { pixel } = await png(await call('maskable-512'))
    expect(pixel(0, 0)).toEqual([255, 0, 0])
    expect(mocks.getFileBuffer).toHaveBeenCalledTimes(2)
  })

  it('variante desconhecida: 404', async () => {
    const res = await call('1024')
    expect(res.status).toBe(404)
    await expect(res.json()).resolves.toMatchObject({ success: false })
  })

  it('cache: um ano com ?v= (a URL muda a cada envio e deploy); cinco minutos sem', async () => {
    expect((await call('192')).headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect((await call('192', '')).headers.get('cache-control')).toBe('public, max-age=300')
  })
})
