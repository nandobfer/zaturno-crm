import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(), list: vi.fn(), read: vi.fn(), options: vi.fn(), create: vi.fn(), update: vi.fn(), reconnect: vi.fn(), activate: vi.fn(), pause: vi.fn(), verify: vi.fn(), test: vi.fn(), diagnostics: vi.fn(),
  evidence: vi.fn(), saveEvidence: vi.fn(), simulate: vi.fn(), reprocess: vi.fn(), resolve: vi.fn(), issue: vi.fn(), proof: vi.fn(),
}))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/auth/server', async () => ({ ...(await vi.importActual<object>('@/lib/auth/errors')), requireCompany: mocks.requireCompany, getAuthContext: vi.fn() }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/connection-service', () => ({
  listConnections: mocks.list, getConnection: mocks.read, getConnectionOptions: mocks.options, createConnection: mocks.create, updateConnection: mocks.update, reconnectConnection: mocks.reconnect, activateConnection: mocks.activate, pauseConnection: mocks.pause,
}))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/activation-proof', () => ({ issueActivationProof: mocks.issue, assertActivationProof: mocks.proof }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/verification-service', () => ({ verifyConnection: mocks.verify, testConnection: mocks.test }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/diagnostics-service', () => ({ getDiagnostics: mocks.diagnostics }))
vi.mock('@/features/marketing/conversions/services/conversion-evidence', () => ({ getConversionEvidence: mocks.evidence, saveConversionEvidence: mocks.saveEvidence }))
vi.mock('@/features/marketing/conversions/services/meta-delivery-actions', () => ({ simulateMetaDelivery: mocks.simulate, reprocessMetaDelivery: mocks.reprocess, resolveMetaDelivery: mocks.resolve }))

import * as connections from '@/app/api/[slug]/marketing/meta-whatsapp/connections/route'
import * as options from '@/app/api/[slug]/marketing/meta-whatsapp/connections/options/route'
import * as connection from '@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/route'
import * as verify from '@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/verify/route'
import * as reconnect from '@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/reconnect/route'
import * as test from '@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/test/route'
import * as activate from '@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/activate/route'
import * as confirmation from '@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/activate/confirmation/route'
import * as pause from '@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/pause/route'
import * as diagnostics from '@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/diagnostics/route'
import * as evidence from '@/app/api/[slug]/leads/[id]/marketing/conversions/[conversionId]/evidence/route'
import * as simulate from '@/app/api/[slug]/leads/[id]/marketing/conversions/[conversionId]/meta/simulate/route'
import * as reprocess from '@/app/api/[slug]/leads/[id]/marketing/conversions/[conversionId]/meta/[deliveryId]/reprocess/route'
import * as resolve from '@/app/api/[slug]/leads/[id]/marketing/conversions/[conversionId]/meta/[deliveryId]/resolve/route'
import { DomainError } from '@/lib/auth/company-route'
import { AuthorizationError } from '@/lib/auth/errors'
import { runWithTokenPrincipal } from '@/lib/auth/token-principal-store'
import { companyCtx } from '../../helpers/auth'

/** Rotas da Meta Ads — WhatsApp (ZC-100) pelos handlers reais: 404, 403, validação e repasse ao serviço. */

const ID = 'c'.repeat(24)
const PARAMS = { slug: 'acme', connectionId: ID, id: 'l1', conversionId: 'v1', deliveryId: 'd1' }
const FIELDS = { nome: 'Matriz', whatsappNumberId: ID, contaAnuncios: '55555', datasetId: '77777' }
const TOKEN = 'token-publicitario-com-tamanho'
type Handler = (req: NextRequest, context: { params: Promise<typeof PARAMS> }) => Promise<Response>
const TRUSTED = { origin: 'http://x', 'content-type': 'application/json' }
const call = (handler: unknown, method: string, body?: unknown, headers: Record<string, string> = TRUSTED) =>
  (handler as Handler)(new NextRequest('http://x/api/acme', { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), { params: Promise.resolve(PARAMS) })
const allow = (...keys: string[]) => mocks.requireCompany.mockResolvedValue({ ...companyCtx(['diretoria']), can: (key: string) => keys.includes(key) })

const VIEW = 'marketing.view'
const CONFIGURE = 'marketing.configure'
const SEND = 'marketing.manage_sends'
const ROUTES: Array<[string, unknown, string, unknown, string[], ReturnType<typeof vi.fn>]> = [
  ['listar', connections.GET, 'GET', undefined, [VIEW, CONFIGURE], mocks.list],
  ['opções', options.GET, 'GET', undefined, [VIEW, CONFIGURE], mocks.options],
  ['ler', connection.GET, 'GET', undefined, [VIEW, CONFIGURE], mocks.read],
  ['cadastrar', connections.POST, 'POST', { ...FIELDS, credencial: TOKEN }, [CONFIGURE], mocks.create],
  ['alterar', connection.PUT, 'PUT', { ...FIELDS, revisao: 1, mapeamentos: [] }, [CONFIGURE], mocks.update],
  ['verificar', verify.POST, 'POST', undefined, [CONFIGURE], mocks.verify],
  ['reconectar', reconnect.POST, 'POST', { revisao: 1, credencial: TOKEN }, [CONFIGURE], mocks.reconnect],
  ['testar', test.POST, 'POST', { revisao: 1, codigoTeste: 'TEST1', eventoMeta: 'Purchase' }, [SEND], mocks.test],
  ['ativar', activate.POST, 'POST', { revisao: 1 }, [SEND], mocks.activate],
  ['confirmar a ativação', confirmation.POST, 'POST', { revisao: 1 }, [SEND], mocks.issue],
  ['pausar', pause.POST, 'POST', { revisao: 1 }, [SEND], mocks.pause],
  ['diagnóstico', diagnostics.GET, 'GET', undefined, [VIEW], mocks.diagnostics],
  ['ler comprovação', evidence.GET, 'GET', undefined, [SEND], mocks.evidence],
  ['comprovar', evidence.PUT, 'PUT', { canal: 'outro' }, [SEND], mocks.saveEvidence],
  ['simular', simulate.POST, 'POST', { conexaoId: ID }, [VIEW], mocks.simulate],
  ['reprocessar', reprocess.POST, 'POST', {tentativas:0,situacao:'falha'}, [SEND], mocks.reprocess],
  ['conferir', resolve.POST, 'POST', { recebido: true, tentativa: 't1' }, [SEND], mocks.resolve],
]

beforeEach(() => {
  vi.resetAllMocks()
  for (const [, , , , , service] of ROUTES) service.mockResolvedValue({ id: 'ok' })
})

describe.each(ROUTES)('%s', (_name, handler, method, body, permissions, service) => {
  it('sem acesso à empresa → 404; sem a permissão → 403; com ela → o serviço', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await call(handler, method, body)).status).toBe(404)
    allow(...[VIEW, CONFIGURE, SEND].filter((key) => !permissions.includes(key)))
    expect((await call(handler, method, body)).status).toBe(403)
    expect(service).not.toHaveBeenCalled()
    for (const key of permissions) {
      allow(key)
      expect((await call(handler, method, body)).status).toBe(200)
    }
    expect(service).toHaveBeenCalledTimes(permissions.length)
  })
})

describe('mutações com o cookie da sessão', () => {
  const MUTATIONS = ROUTES.filter(([name, , method]) => method !== 'GET' && name !== 'simular')

  it.each(MUTATIONS)('%s: outra origem, sem origem ou sem JSON é recusada antes de qualquer efeito', async (_name, handler, method, body, _permissions, service) => {
    allow(VIEW, CONFIGURE, SEND)
    expect((await call(handler, method, body, { ...TRUSTED, origin: 'http://outro.x' })).status).toBe(403)
    expect((await call(handler, method, body, { 'content-type': 'application/json' })).status).toBe(403)
    expect((await call(handler, method, body, { ...TRUSTED, 'content-type': 'text/plain' })).status).toBe(415)
    expect(service).not.toHaveBeenCalled()
  })

  it('sem a prova da confirmação, não ativa; a ferramenta não usa cookie e segue com a confirmação dela', async () => {
    allow(SEND)
    mocks.proof.mockRejectedValueOnce(new DomainError(403, 'Confirme', 'ACTIVATION_NOT_CONFIRMED'))
    expect((await call(activate.POST, 'POST', { revisao: 1 })).status).toBe(403)
    expect(mocks.activate).not.toHaveBeenCalled()
    const principal = { authId: 'a', userId: 'u', tokenId: 't', prefixo: 'p' }
    expect((await runWithTokenPrincipal(principal, () => call(activate.POST, 'POST', { revisao: 1 }, {}))).status).toBe(200)
  })
})

describe('validação', () => {
  it.each<[string, unknown, string, unknown]>([
    ['campo desconhecido no cadastro', connections.POST, 'POST', { ...FIELDS, credencial: TOKEN, modo: 'transmissao' }],
    ['credencial na edição', connection.PUT, 'PUT', { ...FIELDS, revisao: 1, mapeamentos: [], credencial: TOKEN }],
    ['ativar sem a revisão', activate.POST, 'POST', {}],
    ['código de teste inventado', test.POST, 'POST', { revisao: 1, codigoTeste: 'abc', eventoMeta: 'Purchase' }],
    ['WhatsApp sem a mensagem', evidence.PUT, 'PUT', { canal: 'whatsapp', conversationId: ID, interactionId: ID }],
    ['clique informado pela pessoa', evidence.PUT, 'PUT', { canal: 'outro', ctwaClid: 'x' }],
    ['teste sem a revisão', test.POST, 'POST', { codigoTeste: 'TEST1', eventoMeta: 'Purchase' }],
    ['conferência sem resposta', resolve.POST, 'POST', { tentativa: 't1' }],
    ['conferência sem a tentativa', resolve.POST, 'POST', { recebido: false }],
  ])('%s é recusado', async (_name, handler, method, body) => {
    allow(VIEW, CONFIGURE, SEND)
    const response = await call(handler, method, body)
    expect([400, 422]).toContain(response.status)
    for (const [, , , , , service] of ROUTES) expect(service).not.toHaveBeenCalled()
  })

  it('conflito de edição chega com o código', async () => {
    allow(SEND)
    mocks.activate.mockRejectedValue(new DomainError(409, 'Alterado', 'META_CONNECTION_CONFLICT'))
    const response = await call(activate.POST, 'POST', { revisao: 1 })
    expect(response.status).toBe(409)
    expect(JSON.stringify(await response.json())).toContain('META_CONNECTION_CONFLICT')
  })
})
