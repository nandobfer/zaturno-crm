import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn(), activeFields: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: mocks.activeFields }))

import { GET } from '@/app/api/[slug]/campaigns/client-fields/route'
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

  it('sem permissão de campanha → 403; slug inexistente/sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['sem-cargo']))
    expect((await get()).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await get()).status).toBe(404)
    expect(mocks.activeFields).not.toHaveBeenCalled()
  })
})
