import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getIntegration: vi.fn(),
  logAuditAction: vi.fn(),
  debug: { info: vi.fn(), step: vi.fn(), request: vi.fn(), response: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

vi.mock('@/lib/integrations/config', () => ({
  getIntegration: mocks.getIntegration,
  getInternalBaseUrl: async () => 'http://127.0.0.1:3868',
}))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => mocks.debug }))
vi.mock('@/lib/db', () => ({ logAuditAction: mocks.logAuditAction, AcaoAuditoria: { ATUALIZAR: 'ATUALIZAR' } }))
vi.mock('@/features/integrations/services/integration-service', () => ({ INTEGRATION_AUDIT_ENTITY: 'Integracao' }))

import { clearSpecCache, findSpecUrlCandidates, loadOpenApiSpec } from '@/features/integrations/openapi/spec-source'
import {
  ExplorerError,
  executeExplorerOperation,
  getExplorerSpec,
} from '@/features/integrations/openapi/explorer-service'
import { EXPLORER_ADAPTER_IDS } from '@/features/integrations/openapi/adapters'

const actor = { userId: 'u1', authId: 'c1' }
const SWAGGER = 'https://smm.exemplo.com/docs'
const SPEC_URL = 'https://smm.exemplo.com/openapi.json'

const spec = {
  openapi: '3.1.0',
  info: { title: 'SMM', version: '1' },
  servers: [{ url: 'https://outro-host.exemplo.com' }],
  paths: {
    '/api/v1/business-partners/{bp}': {
      get: { parameters: [{ name: 'bp', in: 'path', schema: { type: 'string' } }], responses: { '200': { description: 'OK' } } },
    },
    '/api/v1/business-partners/search': {
      post: {
        requestBody: { content: { 'application/json': { schema: { type: 'object' } } } },
        responses: { '200': { description: 'OK' } },
      },
    },
  },
}

const html = `<!doctype html><html><body><div id="swagger-ui"></div><script>
const ui = SwaggerUIBundle({ url: '/openapi.json', dom_id: '#swagger-ui' })</script></body></html>`

const fetchMock = vi.fn()

function route(handlers: Record<string, () => Response>) {
  fetchMock.mockImplementation(async (url: string) => {
    const handler = handlers[url]
    if (!handler) return new Response('not found', { status: 404 })
    const response = handler()
    Object.defineProperty(response, 'url', { value: url })
    return response
  })
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  vi.clearAllMocks()
  clearSpecCache()
  vi.stubGlobal('fetch', fetchMock)
  mocks.getIntegration.mockResolvedValue({
    swaggerUrl: SWAGGER,
    values: { host: 'smtp.exemplo.com', password: 'tok-smm' },
  })
})

afterEach(() => vi.unstubAllGlobals())

describe('localização da especificação', () => {
  it('encontra a URL da especificação no HTML do Swagger UI (relativa à página)', () => {
    expect(findSpecUrlCandidates(html, SWAGGER)).toEqual([SPEC_URL])
  })

  it('URL do /docs (HTML) → baixa o openapi.json indicado pela página', async () => {
    route({
      [SWAGGER]: () => new Response(html, { headers: { 'content-type': 'text/html' } }),
      [SPEC_URL]: () => json(spec),
    })
    const loaded = await loadOpenApiSpec(SWAGGER)
    expect(loaded.specUrl).toBe(SPEC_URL)
    expect(loaded.spec.operations).toHaveLength(2)
  })

  it('HTML sem especificação → erro OpenAPI 3.x em pt-BR', async () => {
    route({ [SWAGGER]: () => new Response('<html>nada</html>', { headers: { 'content-type': 'text/html' } }) })
    await expect(loadOpenApiSpec(SWAGGER)).rejects.toThrow('A URL não publica uma especificação OpenAPI 3.x')
  })

  it('usa cache; refresh força nova leitura', async () => {
    route({ [SPEC_URL]: () => json(spec) })
    await loadOpenApiSpec(SPEC_URL)
    await loadOpenApiSpec(SPEC_URL)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await loadOpenApiSpec(SPEC_URL, { refresh: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('explorador — execução', () => {
  it('nenhuma integração tem adaptador de autenticação', () => {
    expect(EXPLORER_ADAPTER_IDS).toEqual([])
  })

  it('recusa operação que não existe na especificação (sem URL livre)', async () => {
    route({ [SWAGGER]: () => json(spec) })
    await expect(executeExplorerOperation('smtp', { operation: 'GET https://evil.exemplo.com/x' }, actor)).rejects.toMatchObject({ status: 404 })
  })

  it('método que altera dados gera auditoria (sem o corpo) e envia Content-Type', async () => {
    route({
      [SWAGGER]: () => json(spec),
      'https://outro-host.exemplo.com/api/v1/business-partners/search': () => json({ total: 1 }, 201),
    })
    await executeExplorerOperation('smtp', { operation: 'POST /api/v1/business-partners/search', body: '{"query":"paulo jacobs"}' }, actor)
    const [, init] = fetchMock.mock.calls.at(-1)!
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.body).toBe('{"query":"paulo jacobs"}')
    expect(init.redirect).toBe('manual')
    expect(mocks.logAuditAction).toHaveBeenCalledWith(
      expect.objectContaining({
        entidade: 'Integracao',
        entidadeId: 'smtp',
        dadosNovos: { explorador: 'POST /api/v1/business-partners/search', operacao: 'POST /api/v1/business-partners/search', status: 201 },
      }),
    )
    expect(JSON.stringify(mocks.logAuditAction.mock.calls[0][0])).not.toContain('paulo jacobs')
  })

  it('sem adaptador: segue o servers da especificação e NÃO envia credenciais', async () => {
    route({
      [SWAGGER]: () => json(spec),
      'https://outro-host.exemplo.com/api/v1/business-partners/1': () => json({}),
    })
    const dto = await getExplorerSpec('smtp')
    expect(dto.authReady).toBe(false)
    expect(JSON.stringify(dto)).not.toContain('tok-smm')
    await executeExplorerOperation('smtp', { operation: 'GET /api/v1/business-partners/{bp}', path: { bp: '1' } }, actor)
    const [url, init] = fetchMock.mock.calls.at(-1)!
    expect(url).toBe('https://outro-host.exemplo.com/api/v1/business-partners/1')
    expect(init.headers.Authorization).toBeUndefined()
    expect(mocks.logAuditAction).not.toHaveBeenCalled()
  })

  it('sem documentação cadastrada → 409 acionável', async () => {
    mocks.getIntegration.mockResolvedValue({ values: {} })
    await expect(getExplorerSpec('smtp')).rejects.toBeInstanceOf(ExplorerError)
    await expect(getExplorerSpec('smtp')).rejects.toMatchObject({ status: 409 })
  })
})
