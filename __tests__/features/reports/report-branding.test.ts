// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'

const mocks = vi.hoisted(() => ({
  company: { current: null as Record<string, unknown> | null },
  platformPrimaria: null as string | null,
  asset: null as { key: string; contentType: string } | null,
  files: new Map<string, Buffer>(),
  warn: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Company', () => ({
  Company: {
    findById: () => ({
      select: () => ({ lean: () => Promise.resolve(mocks.company.current) }),
    }),
  },
}))
vi.mock('@/features/platform-theme/services/platform-theme-service', () => ({
  getPlatformThemeState: async () => ({ primaria: mocks.platformPrimaria, versions: {} }),
  getPlatformAssetFile: async () => mocks.asset,
}))
vi.mock('@/lib/storage/s3', () => ({ getFileBuffer: async (key: string) => mocks.files.get(key) }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: mocks.warn, info: vi.fn(), error: vi.fn() }) }))

import { brandFromColor } from '@/lib/zaturno/whitelabel'
import { derivePlatformTheme } from '@/lib/platform-theme/derive'
import { reportBrandColors, cropCover, resolveReportBranding, toPdfImage } from '@/features/reports/services/report-branding'
import { REPORT_WARNINGS } from '@/features/reports/constants'
import { PLATFORM_PRIMARY } from '@/lib/companies/theme'

/** PNG pequeno (2×2) para simular logo/capa no storage. */
const png = (width = 2, height = 2) => sharp({ create: { width, height, channels: 4, background: '#ff0000' } }).png().toBuffer()

beforeEach(() => {
  vi.clearAllMocks()
  mocks.company.current = null
  mocks.platformPrimaria = null
  mocks.asset = null
  mocks.files = new Map()
})

describe('cores do relatório vêm do tema', () => {
  it('cada empresa usa a própria cor de marca (ajustada pelo whitelabel), nunca uma cor fixa', () => {
    const a = reportBrandColors({ primaria: '#0B57C4' }, null)
    const b = reportBrandColors({ primaria: '#D93025' }, null)
    expect(a.corPrimaria).toBe(brandFromColor('#0B57C4')!.light.bold)
    expect(b.corPrimaria).toBe(brandFromColor('#D93025')!.light.bold)
    expect(a.corPrimaria).not.toBe(b.corPrimaria)
  })

  it('a secundária válida vira o detalhe; sem ela, o detalhe é a primária', () => {
    expect(reportBrandColors({ primaria: '#0B57C4', secundaria: '#F2A900' }, null).corSecundaria).toBe(brandFromColor('#F2A900')!.light.bold)
    const only = reportBrandColors({ primaria: '#0B57C4' }, null)
    expect(only.corSecundaria).toBe(only.corPrimaria)
  })

  it('cor inválida cai na primária da integração Tema (nada fixo no código)', () => {
    const theme = derivePlatformTheme('#7C3AED').brand.light.bold
    expect(reportBrandColors({ primaria: 'azul' }, '#7C3AED').corPrimaria).toBe(theme)
    expect(reportBrandColors(null, null).corPrimaria).toBe(derivePlatformTheme(null).brand.light.bold)
    // Paridade com a paleta de fábrica da interface (a mesma regra do tema).
    expect(reportBrandColors(null, null).corPrimaria).toBe(PLATFORM_PRIMARY)
  })
})

describe('imagens do PDF', () => {
  it('WEBP/SVG viram PNG (o @react-pdf só desenha PNG e JPG)', async () => {
    const webp = await sharp({ create: { width: 40, height: 20, channels: 4, background: '#00ff00' } }).webp().toBuffer()
    const fromWebp = await toPdfImage(webp, 'image/webp')
    const again = await sharp(fromWebp.data).metadata()
    expect(again.format).toBe('png')
    expect(fromWebp.width).toBe(40)

    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30"><rect width="60" height="30" fill="#123"/></svg>')
    const fromSvg = await toPdfImage(svg, 'image/svg+xml')
    expect((await sharp(fromSvg.data).metadata()).format).toBe('png')
  })

  it('a capa é recortada em 3:1 (enquadramento do hub) e respeita o foco', async () => {
    const wide = await sharp({ create: { width: 900, height: 300, channels: 3, background: '#ffffff' } }).png().toBuffer()
    const cover = await cropCover(wide, 50, 50, 'image/png')
    expect(cover.width / cover.height).toBeCloseTo(3, 1)

    // A imagem larga é cortada na horizontal: foco 0% fica na ponta esquerda, 100% na direita.
    const source = await sharp({ create: { width: 1200, height: 300, channels: 3, background: '#000000' } })
      .composite([{ input: await sharp({ create: { width: 100, height: 300, channels: 3, background: '#ff0000' } }).png().toBuffer(), left: 0, top: 0 }])
      .png()
      .toBuffer()
    const left = await cropCover(source, 0, 50, 'image/png')
    const right = await cropCover(source, 100, 50, 'image/png')
    const pixel = async (buffer: Buffer) => (await sharp(buffer).raw().toBuffer()).subarray(0, 3).join(',')
    // JPEG (qualidade 85): o vermelho chega quase puro à esquerda e ausente à direita.
    const [rLeft] = (await pixel(left.data)).split(',').map(Number)
    const [rRight] = (await pixel(right.data)).split(',').map(Number)
    expect(rLeft).toBeGreaterThan(240)
    expect(rRight).toBeLessThan(20)
  })
})

describe('marca da empresa no relatório', () => {
  it('sem logo: nome no lugar, aviso na resposta e registro no log', async () => {
    mocks.company.current = { nome: 'Órbita Pneus', cores: { primaria: '#0B57C4' }, logo: null, capa: null }
    const branding = await resolveReportBranding('aaaaaaaaaaaaaaaaaaaaaaaa')
    expect(branding.logoEmpresa).toBeNull()
    expect(branding.avisos).toContain(REPORT_WARNINGS.semLogo)
    expect(mocks.warn).toHaveBeenCalled()
  })

  it('com logo e capa: imagem pronta para o PDF, sem avisos', async () => {
    mocks.files.set('logo.png', await png(120, 40))
    mocks.files.set('capa.png', await png(900, 300))
    mocks.company.current = { nome: 'Órbita Pneus', cores: { primaria: '#0B57C4' }, logo: { key: 'logo.png', contentType: 'image/png' }, capa: { key: 'capa.png', contentType: 'image/png', focoX: 50, focoY: 50 } }
    const branding = await resolveReportBranding('aaaaaaaaaaaaaaaaaaaaaaaa')
    expect(branding.logoEmpresa).toMatchObject({ format: 'png', width: 120 })
    expect(branding.capa).toMatchObject({ format: 'jpg' })
    expect(branding.avisos).toEqual([])
  })

  it('logo ilegível não derruba o PDF: cai no nome e avisa', async () => {
    mocks.files.set('logo.png', Buffer.from('não é imagem'))
    mocks.company.current = { nome: 'Órbita Pneus', cores: { primaria: '#0B57C4' }, logo: { key: 'logo.png', contentType: 'image/png' }, capa: null }
    const branding = await resolveReportBranding('aaaaaaaaaaaaaaaaaaaaaaaa')
    expect(branding.logoEmpresa).toBeNull()
    expect(branding.avisos).toContain(REPORT_WARNINGS.logoIlegivel)
  })

  it('sem logo do Zaturno enviado, usa o arquivo de fábrica (fundo claro)', async () => {
    mocks.company.current = { nome: 'Órbita Pneus', cores: { primaria: '#0B57C4' }, logo: null, capa: null }
    const branding = await resolveReportBranding('aaaaaaaaaaaaaaaaaaaaaaaa')
    expect(branding.logoZaturno).toMatchObject({ format: 'png' })
    expect(branding.avisos).not.toContain(REPORT_WARNINGS.zaturnoIlegivel)
  })
})
