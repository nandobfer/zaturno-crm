import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { encode } from 'next-auth/jwt'
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
import middleware, { config, isPublicRoute, PUBLIC_ROUTE_PATTERNS } from '@/middleware'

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

  it('ZC-9/ZC-80: a raiz (página de apresentação), /termos, /privacidade e /exclusao-de-dados abrem sem sessão, com padrão exato', async () => {
    for (const path of ['/', '/termos', '/privacidade', '/exclusao-de-dados']) {
      expect(isPublicRoute(path)).toBe(true)
      const res = await middleware(request(path))
      expect(res.headers.get('x-middleware-next')).toBe('1')
      expect(res.headers.get('location')).toBeNull()
    }
    // O padrão da raiz não abre as demais rotas por prefixo.
    for (const path of ['/inicio', '/acme', '/acme/funil', '/administracao', '/termos/x', '/privacidade-x', '/exclusao-de-dados/x', '/exclusao-de-dados-x']) expect(isPublicRoute(path)).toBe(false)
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

  it('ZC-78: a página do link e as três rotas públicas do "Esqueci minha senha" abrem sem sessão; o resto da integração não', async () => {
    for (const path of ['/reset-password', '/api/integrations/auth/password-reset/request', '/api/integrations/auth/password-reset/verify', '/api/integrations/auth/password-reset/confirm']) {
      expect(isPublicRoute(path), path).toBe(true)
      expect((await middleware(request(path))).headers.get('x-middleware-next')).toBe('1')
    }
    for (const path of ['/api/integrations/auth/password-reset/smtp', '/api/integrations/auth', '/api/integrations/auth/password-reset/request/x', '/reset-password/x']) expect(isPublicRoute(path), path).toBe(false)
    expect((await middleware(request('/api/integrations/auth/password-reset/smtp'))).status).toBe(401)
    // Com sessão, o link do e-mail abre normalmente (não redireciona para o início).
    expect((await middleware(request('/reset-password', validCookie))).headers.get('location')).toBeNull()
  })

  it('ZC-82: a página do convite e as duas rotas públicas do convite abrem sem sessão; a situação dos e-mails não', async () => {
    for (const path of ['/accept-invite', '/api/integrations/auth/invite/verify', '/api/integrations/auth/invite/accept']) {
      expect(isPublicRoute(path), path).toBe(true)
      expect((await middleware(request(path))).headers.get('x-middleware-next')).toBe('1')
    }
    for (const path of ['/api/integrations/auth/emails/status', '/api/integrations/auth/invite/send', '/accept-invite/x']) expect(isPublicRoute(path), path).toBe(false)
    expect((await middleware(request('/api/integrations/auth/emails/status'))).status).toBe(401)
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

  it('ZC-23: quem já entrou e abre /sign-in ou /sign-up com um destino seguro vai para ele (ex.: /assinar); inseguro → /inicio', async () => {
    const assinar = encodeURIComponent('/assinar?plano=terra&ciclo=anual')
    for (const path of [`/sign-in?callbackUrl=${assinar}`, `/sign-up?callbackUrl=${assinar}`]) {
      expect((await middleware(request(path, validCookie))).headers.get('location')).toBe('http://crm.test/assinar?plano=terra&ciclo=anual')
    }
    for (const target of ['https://evil.test/x', '//evil.test', '/sign-in', '/']) {
      expect((await middleware(request(`/sign-up?callbackUrl=${encodeURIComponent(target)}`, validCookie))).headers.get('location')).toBe('http://crm.test/inicio')
    }
  })

  it('ZC-23: o webhook do AbacatePay passa sem sessão (validado pelo segredo na rota), com padrão exato', async () => {
    expect(isPublicRoute('/api/webhooks/payments/abacatepay')).toBe(true)
    expect((await middleware(request('/api/webhooks/payments/abacatepay'))).headers.get('x-middleware-next')).toBe('1')
    expect(isPublicRoute('/api/webhooks/payments/abacatepay/x')).toBe(false)
    expect(isPublicRoute('/api/webhooks/payments/outro')).toBe(false)
    expect(isPublicRoute('/assinar')).toBe(false)
  })

  it('ZC-58: páginas dos agentes, sitemap e robots abrem sem sessão, por padrão exato', async () => {
    for (const path of ['/agente-atendente', '/agente-classificador', '/agente-assistente', '/agente-garimpeiro', '/sitemap.xml', '/robots.txt']) {
      expect(unstable_doesMiddlewareMatch({ config, url: `http://crm.test${path}` })).toBe(true)
      expect(isPublicRoute(path), path).toBe(true)
      expect((await middleware(request(path))).headers.get('x-middleware-next')).toBe('1')
    }
    for (const path of ['/agente-atendente/x', '/agente-vendedor', '/agentes', '/sitemap.xml/x']) expect(isPublicRoute(path), path).toBe(false)
  })

  it('ZC-73: llms.txt e o manifesto ARD (nome atual e antigo) abrem sem sessão, por padrão exato', async () => {
    for (const path of ['/llms.txt', '/.well-known/ard.json', '/.well-known/ai-catalog.json']) {
      expect(unstable_doesMiddlewareMatch({ config, url: `http://crm.test${path}` })).toBe(true)
      expect(isPublicRoute(path), path).toBe(true)
      const res = await middleware(request(path))
      expect(res.headers.get('x-middleware-next')).toBe('1')
      expect(res.headers.get('location')).toBeNull()
    }
    for (const path of ['/llms.txt/x', '/llms-full.txt', '/.well-known/outro.json', '/.well-known/ard.json/x', '/.well-known']) expect(isPublicRoute(path), path).toBe(false)
  })

  it('ZC-49: manifest, service worker e página offline ficam fora do middleware (abrem sem sessão) sem abrir rota protegida', async () => {
    for (const url of ['http://crm.test/manifest.webmanifest', 'http://crm.test/sw.js', 'http://crm.test/sw.js?v=b1.abc', 'http://crm.test/offline.html', 'http://crm.test/offline.html?v=b1.abc']) {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false)
    }
    // Ícones do app instalado e arquivos de marca: públicos pelo padrão já existente do Tema.
    for (const path of ['/api/platform-theme/pwa-icon/512', '/api/platform-theme/pwa-icon/maskable-512', '/api/platform-theme/assets/icone']) {
      expect(unstable_doesMiddlewareMatch({ config, url: `http://crm.test${path}` })).toBe(true)
      expect(isPublicRoute(path)).toBe(true)
      expect((await middleware(request(`${path}?v=x`))).headers.get('x-middleware-next')).toBe('1')
    }
    // O início do app (start_url) e as demais rotas continuam protegidos.
    for (const path of ['/inicio', '/acme/funil', '/offline', '/manifest', '/api/users/me']) {
      expect(unstable_doesMiddlewareMatch({ config, url: `http://crm.test${path}` })).toBe(true)
      expect(isPublicRoute(path)).toBe(false)
    }
    expect((await middleware(request('/inicio'))).headers.get('location')).toBe('http://crm.test/sign-in')
    expect((await middleware(request('/api/users/me'))).status).toBe(401)
    // Nenhum padrão público novo (além das páginas dos agentes, do sitemap e do robots, ZC-58, da descoberta por agentes,
    // ZC-73, e do convite por e-mail, ZC-82).
    expect(PUBLIC_ROUTE_PATTERNS).toEqual([
      '/', '/termos', '/privacidade', '/exclusao-de-dados', '/agente-atendente', '/agente-classificador', '/agente-assistente', '/agente-garimpeiro', '/sitemap.xml', '/robots.txt',
      '/llms.txt', '/.well-known/ard.json', '/.well-known/ai-catalog.json', '/sign-in(.*)', '/sign-up(.*)', '/forgot-password', '/reset-password',
      '/api/integrations/auth/password-reset/(request|verify|confirm)', '/accept-invite', '/api/integrations/auth/invite/(verify|accept)', '/api/auth/(.*)', '/api/platform-theme/(.*)', '/api/entrada/(.*)',
      '/api/mcp', '/api/routines/(.*)', '/api/webhooks/meta', '/api/webhooks/meta-lead-ads', '/api/webhooks/whatsapp-web/[a-f0-9]{24}', '/api/engramind/webhook', '/api/webhooks/payments/abacatepay', '/api/openapi.json', '/api/docs',
    ])
  })

  it('guarda: o middleware (edge) não importa banco, bcrypt nem a configuração completa do Auth.js (só módulos puros)', () => {
    const source = readFileSync(join(process.cwd(), 'src/middleware.ts'), 'utf8')
    const imports = Array.from(source.matchAll(/^import .* from "([^"]+)"/gm), (m) => m[1])
    expect(imports).toEqual(['next/server', 'next-auth/jwt', '@/lib/auth/paths', '@/lib/auth/callback-url'])
    // O módulo do destino também é puro: só importa o de caminhos.
    const callback = readFileSync(join(process.cwd(), 'src/lib/auth/callback-url.ts'), 'utf8')
    expect(Array.from(callback.matchAll(/^import .* from "([^"]+)"/gm), (m) => m[1])).toEqual(['./paths'])
  })
})
