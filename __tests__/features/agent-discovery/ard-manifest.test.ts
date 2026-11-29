import { describe, expect, it } from 'vitest'
import { ARD_PATH, LEGACY_ARD_PATH, buildArdManifest } from '@/features/agent-discovery/ard-manifest'

/** Mesma regex do validador da ARD v0.91 usado pelo Lighthouse (`third-party/ard/ard.js`). */
const URN_REGEX = /^urn:air:([a-zA-Z0-9.-]+)(?::([a-zA-Z0-9._:-]+))?:([a-zA-Z0-9._-]+)$/

describe('manifesto ARD (ZC-73)', () => {
  it('serve nos caminhos atual e antigo do well-known', () => {
    expect(ARD_PATH).toBe('/.well-known/ard.json')
    expect(LEGACY_ARD_PATH).toBe('/.well-known/ai-catalog.json')
  })

  it('cada entrada segue as regras do validador: URN, nome, media type application/*, só url absoluta e 2 a 5 consultas', () => {
    const manifest = JSON.parse(JSON.stringify(buildArdManifest({ origin: 'https://crm.zaturno.com.br' }))) as { entries: Array<Record<string, unknown>> }
    expect(manifest.entries.length).toBeGreaterThan(0)
    for (const entry of manifest.entries) {
      expect(entry.identifier).toMatch(URN_REGEX)
      expect(String(entry.identifier).startsWith('urn:air:crm.zaturno.com.br:')).toBe(true)
      expect(typeof entry.displayName).toBe('string')
      expect(String(entry.displayName).length).toBeGreaterThan(0)
      expect(String(entry.type)).toMatch(/^application\/[0-9A-Za-z][0-9A-Za-z!#$&^_.+-]*$/)
      expect('data' in entry).toBe(false)
      expect(new URL(String(entry.url)).origin).toBe('https://crm.zaturno.com.br')
      const queries = entry.representativeQueries as unknown[]
      expect(queries.length).toBeGreaterThanOrEqual(2)
      expect(queries.length).toBeLessThanOrEqual(5)
      for (const q of queries) expect(typeof q).toBe('string')
    }
    expect(manifest.entries[0]!.url).toBe('https://crm.zaturno.com.br/api/openapi.json')
  })

  it('declara specVersion "1.0" (obrigatório no validador ai-catalog do Lighthouse 13.5)', () => {
    const manifest = buildArdManifest({ origin: 'https://crm.test' }) as unknown as Record<string, unknown>
    expect(typeof manifest.specVersion).toBe('string')
    expect(manifest.specVersion).toBe('1.0')
    expect(Object.keys(manifest).sort()).toEqual(['entries', 'specVersion'])
  })

  it('origem com porta: URN sem a porta, URL com a porta', () => {
    const [entry] = buildArdManifest({ origin: 'http://localhost:3000' }).entries
    expect(entry!.identifier).toBe('urn:air:localhost:zaturno-crm:public-api')
    expect(entry!.identifier).toMatch(URN_REGEX)
    expect(entry!.url).toBe('http://localhost:3000/api/openapi.json')
  })
})
