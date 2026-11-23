import { describe, expect, it } from 'vitest'
import { authPageHref, safeCallbackUrl } from '@/lib/auth/callback-url'
import { safeCallbackUrl as reexported } from '@/features/auth/sign-in-errors'

describe('destino depois de entrar (ZC-23)', () => {
  it('só caminhos relativos do app; externo, protocolo relativo, raiz e telas de entrada → /inicio', () => {
    expect(safeCallbackUrl('/assinar?plano=terra&ciclo=anual')).toBe('/assinar?plano=terra&ciclo=anual')
    for (const bad of ['https://evil.test', '//evil.test', '/\\evil.test', '', null, '/', '/sign-in', '/sign-up/x']) expect(safeCallbackUrl(bad)).toBe('/inicio')
    expect(reexported).toBe(safeCallbackUrl)
  })

  it('links de entrada e cadastro levam o destino; sem destino (ou /inicio) vão sem parâmetro', () => {
    expect(authPageHref('/sign-up', '/assinar?plano=a&ciclo=mensal')).toBe(`/sign-up?callbackUrl=${encodeURIComponent('/assinar?plano=a&ciclo=mensal')}`)
    expect(authPageHref('/sign-in', null)).toBe('/sign-in')
    expect(authPageHref('/sign-in', '/inicio')).toBe('/sign-in')
    expect(authPageHref('/sign-in', 'https://evil.test')).toBe('/sign-in')
  })
})
