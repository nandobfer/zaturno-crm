import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { resolvePublicOrigin, withPublicOrigin } from '@/lib/http/public-origin'

const INTERNAL = 'https://0.0.0.0:4012/api/auth/signout?x=1'
const resolve = (headers: Record<string, string>, url = INTERNAL) => resolvePublicOrigin(new Headers(headers), url)

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
})

describe('resolvePublicOrigin', () => {
  it('usa X-Forwarded-Host + X-Forwarded-Proto (primeiro valor de cada lista)', () => {
    expect(resolve({ 'x-forwarded-host': 'crm.zaturno.com, proxy.interno', 'x-forwarded-proto': 'https,http', host: '0.0.0.0:4012' })).toBe('https://crm.zaturno.com')
  })

  it('só Host: mantém o protocolo da requisição; acesso por ip:porta em HTTP fica em ip:porta', () => {
    expect(resolve({ host: '203.0.113.7:4012' }, 'http://0.0.0.0:4012/sign-in')).toBe('http://203.0.113.7:4012')
    expect(resolve({ host: 'crm.zaturno.com', 'x-forwarded-proto': 'https' }, 'http://0.0.0.0:4012/')).toBe('https://crm.zaturno.com')
  })

  it('host de bind (0.0.0.0, [::]) cai em NEXT_PUBLIC_APP_URL; sem ela, na origem da requisição', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://crm.zaturno.com/')
    expect(resolve({ host: '0.0.0.0:4012', 'x-forwarded-host': '0.0.0.0:4012' })).toBe('https://crm.zaturno.com')
    expect(resolve({ host: '[::]:4012' })).toBe('https://crm.zaturno.com')
    expect(resolve({})).toBe('https://crm.zaturno.com')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
    expect(resolve({ host: '0.0.0.0:4012' })).toBe('https://0.0.0.0:4012')
  })

  it('header malformado é ignorado; localhost vale (dev local); proto desconhecido usa o da requisição', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://crm.zaturno.com')
    expect(resolve({ 'x-forwarded-host': 'evil.com/x@y', host: 'crm.zaturno.com' })).toBe('https://crm.zaturno.com')
    expect(resolve({ host: 'user:senha@evil.com' })).toBe('https://crm.zaturno.com')
    expect(resolve({ host: 'localhost:3000', 'x-forwarded-proto': 'ftp' }, 'http://localhost:3000/')).toBe('http://localhost:3000')
  })

  it('requisição já na origem pública e sem headers: a própria origem', () => {
    expect(resolve({}, 'http://crm.test/x')).toBe('http://crm.test')
  })
})

describe('withPublicOrigin', () => {
  it('troca só a origem, preservando caminho, query, método, headers e corpo', async () => {
    const req = new NextRequest(INTERNAL, { method: 'POST', headers: { host: 'crm.zaturno.com', 'x-forwarded-proto': 'https', cookie: 'a=1' }, body: 'callbackUrl=%2Fsign-in' })
    const out = withPublicOrigin(req)
    expect(out.url).toBe('https://crm.zaturno.com/api/auth/signout?x=1')
    expect(out.method).toBe('POST')
    expect(out.headers.get('cookie')).toBe('a=1')
    expect(await out.text()).toBe('callbackUrl=%2Fsign-in')
  })

  it('já na origem pública: devolve a mesma requisição', () => {
    const req = new NextRequest('https://crm.zaturno.com/api/auth/session', { headers: { host: 'crm.zaturno.com', 'x-forwarded-proto': 'https' } })
    expect(withPublicOrigin(req)).toBe(req)
  })
})
