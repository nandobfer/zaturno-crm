import { describe, expect, it } from 'vitest'
import { platformAssetUrl, platformBrandUrls, platformIcons } from '@/lib/platform-theme/assets'

describe('arquivos de marca da plataforma', () => {
  it('sem envio: os arquivos de fábrica (inclusive as versões escuras e o favicon PNG)', () => {
    expect(platformBrandUrls({})).toEqual({
      logoNome: '/brand/zaturno-logo-nome.webp',
      logoNomeClaro: '/brand/zaturno-logo-nome-escuro.webp',
      iconeTransparente: '/brand/zaturno-icone-transparente.webp',
      iconeTransparenteClaro: '/brand/zaturno-icone-transparente-escuro.webp',
    })
    expect(platformIcons({})).toEqual({ icon: '/brand/zaturno-favicon-512.png', apple: '/brand/zaturno-apple-icon-180.png' })
  })

  it('enviado: a rota pública com a versão (o navegador não segura o antigo)', () => {
    expect(platformAssetUrl('logoNome', { logoNome: '2026-11-20T10:00:00.000Z' })).toBe('/api/platform-theme/assets/logoNome?v=2026-11-20T10%3A00%3A00.000Z')
    // iOS (ZC-49): o enviado vira PNG 180 × 180 pela rota dos ícones do app instalado (SVG/WEBP não valem no iOS).
    expect(platformIcons({ icone: 'v1' })).toEqual({ icon: '/api/platform-theme/assets/icone?v=v1', apple: expect.stringMatching(/^\/api\/platform-theme\/pwa-icon\/apple-180\?v=v1\.[a-z0-9]+$/) })
    expect(platformIcons({ icone: 'v1' }, '#2196F3').apple).not.toBe(platformIcons({ icone: 'v1' }).apple)
  })

  it('logo principal enviado sem versão para fundo claro: null (a interface escurece o principal, nunca o de fábrica)', () => {
    expect(platformAssetUrl('logoNomeClaro', { logoNome: 'v1' })).toBeNull()
    expect(platformAssetUrl('logoNomeClaro', { logoNome: 'v1', logoNomeClaro: 'v2' })).toBe('/api/platform-theme/assets/logoNomeClaro?v=v2')
    expect(platformAssetUrl('iconeTransparenteClaro', { logoNome: 'v1' })).toBe('/brand/zaturno-icone-transparente-escuro.webp')
  })
})
