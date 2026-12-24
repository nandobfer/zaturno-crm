import { afterEach, describe, expect, it, vi } from 'vitest'
import { UMAMI_WEBSITE_ID, analyticsPage, umamiScriptAttributes } from '@/lib/analytics/umami'
import { isTelemetryProduction } from '@/lib/analytics/production'

afterEach(() => vi.unstubAllEnvs())

describe('umamiScriptAttributes', () => {
    it('aponta para o Umami do host com o site do Zaturno', () => {
        const attrs = umamiScriptAttributes()
        expect(attrs.src).toBe('https://analytics.nandoburgos.dev/script.js')
        expect(attrs['data-website-id']).toBe(UMAMI_WEBSITE_ID)
    })

    it('conta só os domínios de produção (dev e prévias ficam de fora)', () => {
        const domains = umamiScriptAttributes()['data-domains'].split(',')
        expect(domains).toEqual(['zaturno.com.br'])
        expect(domains).not.toContain('localhost')
        expect(umamiScriptAttributes()).toMatchObject({ 'data-auto-track': 'false', 'data-auto-pageview': 'false', referrerPolicy: 'no-referrer' })
    })

    it('exige o processo de produção e o projeto Compose correto, inclusive para Prometheus', () => {
        vi.stubEnv('ZATURNO_COMPOSE_PROJECT', 'zaturno')
        expect(isTelemetryProduction()).toBe(false)
        vi.stubEnv('NODE_ENV', 'production')
        expect(isTelemetryProduction()).toBe(true)
        vi.stubEnv('ZATURNO_COMPOSE_PROJECT', 'zaturno-preview')
        expect(isTelemetryProduction()).toBe(false)
    })

    it('usa apenas nomes fixos de telas e omite caminhos desconhecidos ou sensíveis', () => {
        expect(analyticsPage('/?utm_campaign=sigilo')).toBe('/')
        expect(analyticsPage('/acme/dashboard#nome')).toBe('/crm/dashboard')
        expect(analyticsPage('/acme/clientes/abc123/ficha?email=ana#nome')).toBe('/crm/clientes/detalhe')
        expect(analyticsPage('/administracao/empresas/abc123')).toBe('/administracao')
        expect(analyticsPage('/aceitar/segredo')).toBeUndefined()
        expect(analyticsPage('/reset-password?token=segredo')).toBeUndefined()
        expect(analyticsPage('/acme/nao-catalogado/abc123')).toBeUndefined()
    })
})
