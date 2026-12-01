import { describe, expect, it } from 'vitest'
import { UMAMI_WEBSITE_ID, umamiScriptAttributes } from '@/lib/analytics/umami'

describe('umamiScriptAttributes', () => {
    it('aponta para o Umami do host com o site do Zaturno', () => {
        const attrs = umamiScriptAttributes()
        expect(attrs.src).toBe('https://analytics.nandoburgos.dev/script.js')
        expect(attrs['data-website-id']).toBe(UMAMI_WEBSITE_ID)
    })

    it('conta só os domínios de produção (dev e prévias ficam de fora)', () => {
        const domains = umamiScriptAttributes()['data-domains'].split(',')
        expect(domains).toEqual(['zaturno.com.br', 'zaturno.nandoburgos.dev'])
        expect(domains).not.toContain('localhost')
    })
})
