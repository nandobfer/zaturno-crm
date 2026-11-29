import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ landing: vi.fn() }))

vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'crm.test', 'x-forwarded-proto': 'https' }) }))
vi.mock('@/features/landing/services/landing-service', () => ({ getPublicLandingContent: mocks.landing }))

import { GET as llmsTxt } from '@/app/llms.txt/route'
import { GET as ard } from '@/app/.well-known/ard.json/route'
import { GET as legacyArd } from '@/app/.well-known/ai-catalog.json/route'
import { DEFAULT_LANDING_CONTENT } from '@/features/landing/content'

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
  mocks.landing.mockResolvedValue(DEFAULT_LANDING_CONTENT)
})

describe('rotas de descoberta por agentes (ZC-73)', () => {
  it('GET /llms.txt: 200, texto, Markdown com H1 e links absolutos (nunca HTML)', async () => {
    const res = await llmsTxt()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    const body = await res.text()
    expect(body.startsWith('# ')).toBe(true)
    expect(body).not.toContain('<!DOCTYPE')
    expect(body).toContain('](https://crm.test/agente-atendente)')
    expect(mocks.landing).toHaveBeenCalledTimes(1)
  })

  it('GET /.well-known/ard.json: 200, JSON parseável com entries e URL na origem pública', async () => {
    const res = await ard()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8')
    const body = await res.text()
    expect(body.trimStart().startsWith('{')).toBe(true)
    const manifest = JSON.parse(body) as { entries: Array<{ url: string; identifier: string }> }
    expect(manifest.entries[0]).toMatchObject({ url: 'https://crm.test/api/openapi.json', identifier: 'urn:air:crm.test:zaturno-crm:public-api' })
  })

  it('GET /.well-known/ai-catalog.json: o nome antigo responde o mesmo manifesto', async () => {
    const [current, legacy] = await Promise.all([ard(), legacyArd()])
    expect(legacy.status).toBe(200)
    expect(legacy.headers.get('content-type')).toBe('application/json; charset=utf-8')
    const body = await legacy.text()
    expect(body).toBe(await current.text())
    expect((JSON.parse(body) as { specVersion: unknown }).specVersion).toBe('1.0')
  })
})
