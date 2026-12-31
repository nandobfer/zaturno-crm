import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { findSpecUrlCandidates, parseOpenApiSpec } from '@nandobfer/integracoes/server'
import {
  buildPublicApiSpec,
  PUBLIC_ROUTES_OUTSIDE_SPEC,
  PUBLIC_TOKEN_ROUTES,
  SECURITY_SCHEMES,
} from '@/features/public-api/openapi/spec'
import { renderPublicApiDocsHtml } from '@/features/public-api/openapi/docs-page'
import { GET as getSpec } from '@/app/api/openapi.json/route'
import { GET as getDocs } from '@/app/api/docs/route'
import { getIntegrationDef } from '@/lib/integrations/catalog'
import { PUBLIC_API_SPEC_PATH } from '@/lib/public-api/paths'
import packageJson from '../../../package.json'

/**
 * Documentação OpenAPI da API do CRM: especificação válida para o explorador, cobertura de
 * todas as rotas públicas por token e páginas públicas.
 */

/** Rotas públicas declaradas em `PUBLIC_ROUTE_PATTERNS` do middleware. */
function middlewarePublicRoutes(): string[] {
  const source = readFileSync(join(process.cwd(), 'src/middleware.ts'), 'utf8')
  const block = source.slice(source.indexOf('PUBLIC_ROUTE_PATTERNS = ['), source.indexOf('] as const'))
  return Array.from(block.matchAll(/^\s*"([^"]+)"/gm), (m) => m[1])
}

describe('buildPublicApiSpec', () => {
  it('é OpenAPI 3.1 aceito pelo explorador, com a versão do package.json', () => {
    const spec = parseOpenApiSpec(buildPublicApiSpec())
    expect(spec.openapi).toBe('3.1.0')
    expect(spec.info).toMatchObject({ title: 'API do CRM', version: packageJson.version })
    expect(spec.servers).toEqual(['/'])
    expect(spec.operations.map((op) => op.key).sort()).toEqual([
      'GET /api/entrada/v1/{slug}/marketing/sites/{siteId}/config',
      'GET /api/entrada/v1/{slug}/status',
      'GET /api/webhooks/meta',
      'GET /api/webhooks/meta-lead-ads',
      'POST /api/entrada/v1/{slug}/clientes',
      'POST /api/entrada/v1/{slug}/estoque',
      'POST /api/entrada/v1/{slug}/historico-compras',
      ...['consentimento', 'consentimento/revogar', 'diagnostico', 'formularios/{formId}/captura', 'formularios/{formId}/submissoes', 'transferencia', 'transferencia/resgatar', 'whatsapp/referencias'].map((path) => `POST /api/entrada/v1/{slug}/marketing/sites/{siteId}/${path}`),
      'POST /api/entrada/v1/{slug}/ofertas',
      'POST /api/entrada/v1/{slug}/produtos',
      'POST /api/mcp',
      'POST /api/webhooks/meta',
      'POST /api/webhooks/meta-lead-ads',
    ])
  })

  it('API de entrada: token da empresa, status 200/400/401/403/404/409 e corpos gerados dos schemas Zod das rotas', () => {
    const raw = buildPublicApiSpec() as {
      paths: Record<string, Record<string, { security?: unknown; responses: object }>>
      components: { schemas: Record<string, { properties?: Record<string, unknown>; required?: string[] }> }
    }
    for (const entidade of ['clientes', 'produtos', 'ofertas', 'estoque', 'historico-compras']) {
      const op = raw.paths[`/api/entrada/v1/{slug}/${entidade}`]!.post!
      expect(op.security).toEqual([{ [SECURITY_SCHEMES.companyToken]: [] }])
      expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(['200', '400', '401', '403', '404', '409']))
    }
    expect(raw.components.schemas.Cliente!.required).toEqual(expect.arrayContaining(['codigoExterno', 'documento']))
    expect(Object.keys(raw.components.schemas.Cliente!.properties!)).toEqual(expect.arrayContaining(['contatos', 'filial', 'vendedorEmail', 'endereco']))
    // Regionais e filiais são do cadastro do CRM: não entram pela API de entrada.
    expect(raw.paths['/api/entrada/v1/{slug}/filiais']).toBeUndefined()
    expect(raw.paths['/api/entrada/v1/{slug}/regionais']).toBeUndefined()
    expect(raw.components.schemas.Filial).toBeUndefined()
    expect(raw.components.schemas.Oferta!.required).toEqual(expect.arrayContaining(['codigo', 'nome', 'vigencia', 'itens']))
    expect(raw.components.schemas.Produto!.required).toEqual(['sku', 'nome'])
    expect(Object.keys(raw.components.schemas.Produto!.properties!)).toEqual(expect.arrayContaining(['preco', 'precos', 'campos']))
    // Estoque (issue #116): só produto, filial e disponível são obrigatórios.
    expect(raw.components.schemas.Estoque!.required).toEqual(['produto', 'filial', 'disponivel'])
    expect(Object.keys(raw.components.schemas.Estoque!.properties!)).toEqual(expect.arrayContaining(['reservado', 'emTransito', 'previsaoChegada', 'estoqueMinimo']))
    // Histórico de compras (issue #125): agregado mensal, todos os campos obrigatórios.
    expect(raw.components.schemas.HistoricoCompras!.required).toEqual(['cliente', 'produto', 'filial', 'mes', 'quantidade'])
    // Data da última compra: opcional, AAAA-MM-DD.
    expect(Object.keys(raw.components.schemas.HistoricoCompras!.properties!)).toContain('ultimaCompra')
  })

  it('documenta o MCP do Zaturno (token pessoal, ZC-19) e não documenta link público de mídia', () => {
    const raw = buildPublicApiSpec() as {
      paths: Record<string, Record<string, { security?: Array<Record<string, unknown>>; responses: Record<string, unknown> }>>
      components: { securitySchemes: Record<string, { scheme?: string }>; schemas: Record<string, unknown> }
    }
    const mcp = raw.paths['/api/mcp']!.post!
    expect(mcp.security).toEqual([{ [SECURITY_SCHEMES.personalToken]: [] }])
    expect(Object.keys(mcp.responses)).toEqual(expect.arrayContaining(['200', '202', '401', '403']))
    expect(raw.components.securitySchemes[SECURITY_SCHEMES.personalToken]!.scheme).toBe('bearer')
    expect(raw.paths['/api/public/media/{token}']).toBeUndefined()
    expect(Object.keys(raw.components.securitySchemes).sort()).toEqual([SECURITY_SCHEMES.companyToken, SECURITY_SCHEMES.metaSignature, SECURITY_SCHEMES.personalToken, 'siteCredential'].sort())
  })

  it('sites do Marketing (ZC-94): credencial só no envio do servidor e corpos dos schemas Zod das rotas', () => {
    const raw = buildPublicApiSpec() as {
      paths: Record<string, Record<string, { security?: unknown; responses: object }>>
      components: { schemas: Record<string, { properties?: Record<string, unknown>; additionalProperties?: unknown }> }
    }
    const site = '/api/entrada/v1/{slug}/marketing/sites/{siteId}'
    const server = raw.paths[`${site}/formularios/{formId}/submissoes`]!.post!
    expect(server.security).toEqual([{ siteCredential: [] }])
    expect(Object.keys(server.responses)).toEqual(expect.arrayContaining(['202', '400', '401', '404', '409', '413', '429']))
    expect(raw.paths[`${site}/formularios/{formId}/captura`]!.post!.security).toEqual([])
    expect(Object.keys(raw.components.schemas.MarketingSubmissao!.properties!).sort()).toEqual(['atribuicao', 'campos', 'consentimento', 'sinais', 'submissaoId', 'visitas'])
    expect(raw.components.schemas.MarketingSubmissao!.additionalProperties).toBe(false)
  })

  it('referência do WhatsApp (ZC-97): rota do navegador, sem aceitar número nem contato', () => {
    const raw = buildPublicApiSpec() as {
      paths: Record<string, Record<string, { security?: unknown; responses: object }>>
      components: { schemas: Record<string, { properties?: Record<string, unknown>; additionalProperties?: unknown }> }
    }
    const route = raw.paths['/api/entrada/v1/{slug}/marketing/sites/{siteId}/whatsapp/referencias']!
    expect(Object.keys(route)).toEqual(['post'])
    expect(route.post!.security).toEqual([])
    const schema = raw.components.schemas.MarketingReferenciaWhatsApp!
    expect(Object.keys(schema.properties!).sort()).toEqual(['atribuicao', 'botao', 'outrosComprovantes', 'sessao', 'solicitacao'])
    expect(schema.additionalProperties).toBe(false)
  })

  it('toda rota pública do middleware está documentada ou explicitamente fora da especificação', () => {
    const documented = PUBLIC_TOKEN_ROUTES.map((route) => route.matcher)
    const outside: readonly string[] = PUBLIC_ROUTES_OUTSIDE_SPEC
    const routes = middlewarePublicRoutes()
    expect(routes.length).toBeGreaterThan(0)
    const undocumented = routes.filter((route) => !documented.includes(route as never) && !outside.includes(route))
    // Nova rota pública por token? Documente em src/features/public-api/openapi/spec.ts (AGENTS.md).
    expect(undocumented).toEqual([])

    const paths = Object.keys((buildPublicApiSpec() as { paths: object }).paths)
    for (const route of PUBLIC_TOKEN_ROUTES) expect(paths).toContain(route.path)
  })

  it('webhook da Meta: handshake sem segurança, eventos pela assinatura e corpo do schema Zod da rota', () => {
    const raw = buildPublicApiSpec() as {
      paths: Record<string, Record<string, { security?: unknown; responses: object; parameters?: Array<{ name: string }> }>>
      components: { schemas: Record<string, { properties?: Record<string, unknown> }> }
    }
    const webhook = raw.paths['/api/webhooks/meta']!
    expect(webhook.get!.security).toEqual([])
    expect(webhook.get!.parameters!.map((p) => p.name)).toEqual(['hub.mode', 'hub.verify_token', 'hub.challenge'])
    expect(Object.keys(webhook.get!.responses)).toEqual(['200', '403'])
    expect(webhook.post!.security).toEqual([{ [SECURITY_SCHEMES.metaSignature]: [] }])
    expect(Object.keys(webhook.post!.responses)).toEqual(['200', '401'])
    expect(Object.keys(raw.components.schemas.MetaWebhookBody!.properties!)).toEqual(['object', 'entry'])
  })

  it('não documenta rotinas/crons', () => {
    const paths = Object.keys((buildPublicApiSpec() as { paths: object }).paths)
    expect(paths.some((p) => p.startsWith('/api/routines'))).toBe(false)
  })
})

describe('rotas públicas da documentação', () => {
  it('GET /api/openapi.json devolve a especificação com cache público', async () => {
    const res = getSpec()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('public')
    const body = await res.json()
    expect(body.openapi).toBe('3.1.0')
  })

  it('GET /api/docs devolve o Swagger UI apontando para a especificação', async () => {
    const res = getDocs()
    expect(res.headers.get('content-type')).toContain('text/html')
    const html = await res.text()
    expect(findSpecUrlCandidates(html, 'https://crm.exemplo.com/api/docs')).toContain(
      'https://crm.exemplo.com/api/openapi.json',
    )
  })

  it('escapa o caminho da especificação no HTML', () => {
    const html = renderPublicApiDocsHtml('/x"</script><b>')
    expect(html).not.toContain('</script><b>')
    expect(html.match(/<\/script>/g)).toHaveLength(2)
  })

  it('as duas rotas são públicas no middleware', () => {
    expect(middlewarePublicRoutes()).toEqual(expect.arrayContaining(['/api/openapi.json', '/api/docs']))
  })

  it('a integração API do CRM usa a especificação como documentação gerenciada', () => {
    expect(getIntegrationDef('crm_api').managedSwaggerPath).toBe(PUBLIC_API_SPEC_PATH)
  })
})

describe('limite do plano na API de entrada de clientes (ZC-12)', () => {
  it('o 409 de clientes documenta SOURCE_NOT_API e PLAN_LIMIT_REACHED (lote inteiro recusado) com exemplos', () => {
    const spec = buildPublicApiSpec({ version: 'test' }) as { paths: Record<string, { post: { responses: Record<string, { description: string; content: Record<string, { examples?: Record<string, { value: { code: string } }> }> }> } }> }
    const conflict = spec.paths['/api/entrada/v1/{slug}/clientes']!.post.responses['409']!
    expect(conflict.description).toContain('PLAN_LIMIT_REACHED')
    const examples = conflict.content['application/json']!.examples!
    expect(Object.values(examples).map((example) => example.value.code).sort()).toEqual(['PLAN_LIMIT_REACHED', 'SOURCE_NOT_API'])
    const products = spec.paths['/api/entrada/v1/{slug}/produtos']!.post.responses['409']!
    expect(products.description).not.toContain('PLAN_LIMIT_REACHED')
  })
})
