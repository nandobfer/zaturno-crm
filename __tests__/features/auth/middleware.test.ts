import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { encode } from 'next-auth/jwt'
import middleware, { isPublicRoute } from '@/middleware'

const SECRET = 'segredo-de-teste-com-32-caracteres!!'
const COOKIE = 'authjs.session-token'
let validCookie = ''

beforeAll(async () => {
  process.env.AUTH_SECRET = SECRET
  const token = await encode({ token: { id: 'a1a1a1a1a1a1a1a1a1a1a1a1', sub: 'a1a1a1a1a1a1a1a1a1a1a1a1' }, secret: SECRET, salt: COOKIE })
  validCookie = `${COOKIE}=${token}`
})

const request = (path: string, cookie?: string) => new NextRequest(`http://crm.test${path}`, cookie ? { headers: { cookie } } : undefined)

describe('middleware de autenticação', () => {
  it('sem sessão: página protegida vai para /sign-in com o destino; o início do app (/inicio) vai sem destino', async () => {
    const res = await middleware(request('/acme/funil?etapa=2'))
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe('http://crm.test/sign-in?callbackUrl=%2Facme%2Ffunil%3Fetapa%3D2')
    expect((await middleware(request('/inicio'))).headers.get('location')).toBe('http://crm.test/sign-in')
  })

  it('ZC-9: a raiz (página de apresentação), /termos e /privacidade abrem sem sessão, com padrão exato', async () => {
    for (const path of ['/', '/termos', '/privacidade']) {
      expect(isPublicRoute(path)).toBe(true)
      const res = await middleware(request(path))
      expect(res.headers.get('x-middleware-next')).toBe('1')
      expect(res.headers.get('location')).toBeNull()
    }
    // O padrão da raiz não abre as demais rotas por prefixo.
    for (const path of ['/inicio', '/acme', '/acme/funil', '/administracao', '/termos/x', '/privacidade-x']) expect(isPublicRoute(path)).toBe(false)
  })

  it('sem sessão: API protegida responde 401 em JSON', async () => {
    const res = await middleware(request('/api/users/me'))
    expect(res.status).toBe(401)
    await expect(res.json()).resolves.toMatchObject({ success: false, code: 'UNAUTHENTICATED' })
  })

  it('cookie adulterado ou assinado com outro segredo não vale como sessão', async () => {
    const forged = await encode({ token: { id: 'x' }, secret: 'outro-segredo-com-32-caracteres!!!!!', salt: COOKIE })
    expect((await middleware(request('/api/users/me', `${COOKIE}=${forged}`))).status).toBe(401)
    expect((await middleware(request('/api/users/me', `${COOKIE}=lixo`))).status).toBe(401)
  })

  it('rotas públicas continuam abertas sem sessão (entrada, cadastro, Auth.js, API de entrada, rotinas, docs)', async () => {
    for (const path of ['/sign-in', '/sign-up', '/forgot-password', '/api/platform-theme/assets/logoNome', '/api/auth/session', '/api/auth/register', '/api/entrada/v1/acme/clientes', '/api/routines/scheduler-tick', '/api/openapi.json', '/api/docs']) {
      expect(isPublicRoute(path)).toBe(true)
      const res = await middleware(request(path))
      expect(res.headers.get('x-middleware-next')).toBe('1')
    }
    expect(isPublicRoute('/api/users')).toBe(false)
    expect(isPublicRoute('/api/integrations/tema/settings')).toBe(false)
  })

  it('MCP (ZC-19): /api/mcp passa sem sessão (autenticado pelo token pessoal na rota), com padrão exato', async () => {
    expect(isPublicRoute('/api/mcp')).toBe(true)
    expect((await middleware(request('/api/mcp'))).headers.get('x-middleware-next')).toBe('1')
    expect(isPublicRoute('/api/mcp/outra')).toBe(false)
    expect(isPublicRoute('/api/mcpx')).toBe(false)
  })

  it('com sessão, /forgot-password abre normalmente (não volta para /)', async () => {
    const res = await middleware(request('/forgot-password', validCookie))
    expect(res.headers.get('x-middleware-next')).toBe('1')
    expect(res.headers.get('location')).toBeNull()
  })

  it('com sessão: segue; quem já entrou e abre /sign-in ou /sign-up vai para o início do app (/inicio)', async () => {
    expect((await middleware(request('/api/users/me', validCookie))).headers.get('x-middleware-next')).toBe('1')
    expect((await middleware(request('/acme/funil', validCookie))).headers.get('x-middleware-next')).toBe('1')
    for (const path of ['/sign-in', '/sign-up']) {
      const res = await middleware(request(path, validCookie))
      expect(res.headers.get('location')).toBe('http://crm.test/inicio')
    }
    // A página de apresentação continua aberta para quem tem sessão (sem redirecionar).
    expect((await middleware(request('/', validCookie))).headers.get('x-middleware-next')).toBe('1')
  })

  it('guarda: o middleware (edge) não importa banco, bcrypt nem a configuração completa do Auth.js (só o módulo puro de caminhos)', () => {
    const source = readFileSync(join(process.cwd(), 'src/middleware.ts'), 'utf8')
    const imports = Array.from(source.matchAll(/^import .* from "([^"]+)"/gm), (m) => m[1])
    expect(imports).toEqual(['next/server', 'next-auth/jwt', '@/lib/auth/paths'])
  })
})
