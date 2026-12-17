import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn(), activeFields: vi.fn(), compute: vi.fn(), listClients: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: mocks.activeFields }))
vi.mock('@/lib/db/models/CustomField', () => {
  const defs = [
    { chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Varejo', 'Indústria'], permissao: null, usos: { filtro: true } },
    { chave: 'obs', rotulo: 'Observação', tipo: 'texto', opcoes: [], permissao: null },
    // Campo de lista legado, sem a marca "Filtro na lista" (o catálogo não o oferece).
    { chave: 'legado', rotulo: 'Legado', tipo: 'lista', opcoes: ['A'], permissao: null },
  ]
  const query = (filter: { chave: { $in: string[] } }) => {
    const chain = { select: () => chain, lean: async () => defs.filter((def) => filter.chave.$in.includes(def.chave)) }
    return chain
  }
  return { CustomField: { find: query } }
})
// Nenhum segmento gravado usa o campo legado.
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/lib/db/models/AudiencePreset', () => ({ AudiencePreset: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/features/campaigns/services/audience-service', () => ({
  computeAudience: mocks.compute,
  listAudienceClients: mocks.listClients,
  audienceSample: async () => null,
  audienceClassificadorSummary: async () => null,
  revenueStatus: async () => ({ disponivel: false, motivo: null }),
}))
vi.mock('@/features/clients/services/purchase-status-service', () => ({ getPurchaseRules: async () => ({ empresa: {}, filiais: new Map() }), usesRiskBand: () => false }))
vi.mock('@/features/purchase-history/services/purchase-history-service', () => ({ purchaseHistoryStatus: () => null }))
vi.mock('@/features/clients/constants', async (original) => ({ ...(await original<object>()), purchaseWindowText: () => '' }))

import { GET } from '@/app/api/[slug]/campaigns/client-fields/route'
import { POST as PREVIEW } from '@/app/api/[slug]/campaigns/audience-preview/route'
import { POST as CLIENTS } from '@/app/api/[slug]/campaigns/audience-clients/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const get = () => GET(new NextRequest('http://x/api/acme/campaigns/client-fields'), params)
const field = (chave: string, tipo: string, extra: Record<string, unknown> = {}) => ({
  id: chave,
  chave,
  rotulo: chave.toUpperCase(),
  tipo,
  opcoes: tipo.startsWith('lista') ? ['A', 'B'] : [],
  permissao: null,
  usos: { lista: false, filtro: true, funil: false },
  arquivado: false,
  ...extra,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
  mocks.activeFields.mockResolvedValue([
    field('categoria', 'lista'),
    field('porte', 'lista_multipla'),
    field('ramo', 'lista', { usos: { lista: true, filtro: false, funil: false } }),
    field('credito', 'lista', { permissao: 'clients.credit.view' }),
    field('frota', 'numero'),
    field('vip', 'sim_nao'),
    field('obs', 'texto'),
  ])
})

describe('GET /api/{slug}/campaigns/client-fields', () => {
  it('devolve só os campos de lista ativos da empresa com "Filtro na lista" e sem permissão própria', async () => {
    const res = await get()
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual([
      { chave: 'categoria', rotulo: 'CATEGORIA', tipo: 'lista', opcoes: ['A', 'B'] },
      { chave: 'porte', rotulo: 'PORTE', tipo: 'lista_multipla', opcoes: ['A', 'B'] },
    ])
    expect(mocks.activeFields).toHaveBeenCalledWith(IDS.companyA, 'clientes')
  })

  it('prévia e lista do público recusam campo que não pode segmentar (422) sem consultar clientes; o válido vai na grafia do campo', async () => {
    const post = (route: typeof PREVIEW, chave: string, valores: string[]) =>
      route(new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ filiais: 'todas', filtros: { camposCliente: [{ chave, valores }] } }) }), params)
    mocks.compute.mockResolvedValue({ clientes: 0, contatos: 0, exclusoes: {}, historico: {}, porFiltro: {}, porSituacao: {}, situacaoOpcoes: {}, porVendedor: new Map() })
    mocks.listClients.mockResolvedValue({ clientes: 0, contatos: 0, itens: [] })
    for (const route of [PREVIEW, CLIENTS]) {
      const refused = await post(route, 'obs', ['João'])
      expect(refused.status).toBe(422)
      expect((await post(route, 'ramo', ['A'])).status).toBe(422)
      expect((await post(route, 'legado', ['A'])).status).toBe(422)
    }
    expect(mocks.compute).not.toHaveBeenCalled()
    expect(mocks.listClients).not.toHaveBeenCalled()
    expect((await post(PREVIEW, 'categoria', ['industria'])).status).toBe(200)
    expect(mocks.compute.mock.calls[0]![1]).toMatchObject({ filtros: { camposCliente: [{ chave: 'categoria', valores: ['Indústria'] }] } })
    expect((await post(CLIENTS, 'categoria', ['VAREJO'])).status).toBe(200)
    expect(mocks.listClients.mock.calls[0]![1]).toMatchObject({ filtros: { camposCliente: [{ chave: 'categoria', valores: ['Varejo'] }] } })
  })

  it('sem permissão de campanha → 403; slug inexistente/sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['sem-cargo']))
    expect((await get()).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await get()).status).toBe(404)
    expect(mocks.activeFields).not.toHaveBeenCalled()
  })
})
