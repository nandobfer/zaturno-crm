import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * Rotas do quadro configurável do funil (ZC-29): empresa pelo slug (404 genérica), `funnel.columns.edit`
 * em toda escrita (403 sem ela) e leitura do quadro com o acesso à empresa.
 */

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())

import { GET as boardRoute } from '@/app/api/[slug]/funnel/board/route'
import { POST as createRoute } from '@/app/api/[slug]/funnel/columns/route'
import { DELETE as deleteRoute, PATCH as patchRoute } from '@/app/api/[slug]/funnel/columns/[key]/route'
import { PUT as orderRoute } from '@/app/api/[slug]/funnel/columns/order/route'
import { PUT as automationsRoute } from '@/app/api/[slug]/funnel/automations/route'
import { POST as restoreRoute } from '@/app/api/[slug]/funnel/restore/route'
import * as service from '@/features/funnel/services/funnel-board-service'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'
import { MCP_TOOLS } from '@/features/mcp/tools'
import { invokeRouteTool } from '@/features/mcp/server/route-invoker'
import type { RouteToolDef } from '@/features/mcp/tools/define'

const request = (method: string, body?: unknown) => new NextRequest('http://x', { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
const slug = { params: Promise.resolve({ slug: 'acme' }) }
const withKey = { params: Promise.resolve({ slug: 'acme', key: 'lead' }) }
const column = { nome: 'Negociação', cor: '#2563EB', icone: 'handshake', descricao: '', permiteCriacao: false, cancelaCotacoes: false, exigeJustificativa: false }

/** Cada rota de escrita, com o corpo válido e a função do serviço que ela chama. */
const writes = [
  { name: 'POST /columns', call: () => createRoute(request('POST', column), slug), fn: 'createFunnelColumn' },
  { name: 'PATCH /columns/[key]', call: () => patchRoute(request('PATCH', { nome: 'Interessado' }), withKey), fn: 'updateFunnelColumn' },
  { name: 'DELETE /columns/[key]', call: () => deleteRoute(request('DELETE'), withKey), fn: 'deleteFunnelColumn' },
  { name: 'PUT /columns/order', call: () => orderRoute(request('PUT', { ordem: ['lead', 'prospeccao', 'venda_quente', 'convertido'] }), slug), fn: 'reorderFunnelColumns' },
  { name: 'PUT /automations', call: () => automationsRoute(request('PUT', { entrada: 'prospeccao', resposta: null, primeiraCotacao: null }), slug), fn: 'updateFunnelAutomations' },
  { name: 'POST /restore', call: () => restoreRoute(request('POST'), slug), fn: 'restoreFunnelBoard' },
] as const

beforeEach(() => vi.clearAllMocks())

describe('rotas do quadro do funil', () => {
  it.each(writes)('$name: sem funnel.columns.edit → 403, sem chamar o serviço', async ({ call, fn }) => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    expect((await call()).status).toBe(403)
    expect(service[fn]).not.toHaveBeenCalled()
  })

  it.each(writes)('$name: slug inexistente ou sem acesso → 404', async ({ call, fn }) => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await call()).status).toBe(404)
    expect(service[fn]).not.toHaveBeenCalled()
  })

  it.each(writes)('$name: com a permissão (Gerente) chama o serviço da empresa da rota', async ({ call, fn }) => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const res = await call()
    expect(res.status).toBeLessThan(300)
    expect(service[fn]).toHaveBeenCalledTimes(1)
  })

  it('GET /board: qualquer pessoa com acesso à empresa lê o quadro; sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const res = await boardRoute(request('GET'), slug)
    expect(res.status).toBe(200)
    expect((await res.json()).data.automacoes.entrada).toBe('prospeccao')
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await boardRoute(request('GET'), slug)).status).toBe(404)
  })

  it('ferramentas MCP do quadro: risco, permissão e a rota real que cada uma chama', async () => {
    const expected: Record<string, { risco: string; fn: keyof typeof service; args: Record<string, unknown> }> = {
      funil_quadro_ler: { risco: 'read', fn: 'getFunnelBoard', args: {} },
      funil_coluna_criar: { risco: 'write', fn: 'createFunnelColumn', args: column },
      funil_coluna_editar: { risco: 'write', fn: 'updateFunnelColumn', args: { key: 'lead', nome: 'Interessado' } },
      funil_colunas_reordenar: { risco: 'write', fn: 'reorderFunnelColumns', args: { ordem: ['lead', 'prospeccao', 'venda_quente', 'convertido'] } },
      funil_coluna_excluir: { risco: 'destructive', fn: 'deleteFunnelColumn', args: { key: 'col-x' } },
      funil_automacoes_editar: { risco: 'write', fn: 'updateFunnelAutomations', args: { entrada: 'prospeccao', resposta: null, primeiraCotacao: null } },
      funil_quadro_restaurar: { risco: 'destructive', fn: 'restoreFunnelBoard', args: {} },
    }
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    for (const [name, spec] of Object.entries(expected)) {
      const tool = MCP_TOOLS.find((item) => item.name === name) as RouteToolDef | undefined
      expect(tool, name).toBeTruthy()
      expect(tool!.risco).toBe(spec.risco)
      expect(tool!.permissoes).toEqual(name === 'funil_quadro_ler' ? ['funnel.view'] : ['funnel.columns.edit'])
      const result = await invokeRouteTool(tool!, tool!.input.parse(spec.args) as Record<string, unknown>, { slug: 'acme' })
      expect(result.ok, name).toBe(true)
      expect(service[spec.fn], name).toHaveBeenCalled()
    }
    // A chave da coluna sai do caminho, não do corpo.
    expect(vi.mocked(service.deleteFunnelColumn).mock.calls.at(-1)![1]).toBe('col-x')
  })

  it('PUT /automations: resposta igual à entrada → 400 pelo schema', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const res = await automationsRoute(request('PUT', { entrada: 'lead', resposta: 'lead', primeiraCotacao: null }), slug)
    expect(res.status).toBe(400)
    expect(service.updateFunnelAutomations).not.toHaveBeenCalled()
  })
})
