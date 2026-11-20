import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ source: vi.fn(), compras: vi.fn(), resumo: vi.fn(), credito: vi.fn(), frota: vi.fn(), status: vi.fn() }))

vi.mock('@/features/data-sources/services/data-source-service', async () => {
  const actual = await vi.importActual<typeof import('@/features/data-sources/services/data-source-service')>('@/features/data-sources/services/data-source-service')
  return { getEntitySource: mocks.source, hasCapability: actual.hasCapability }
})
vi.mock('@/features/data-sources/panels/provider', () => ({
  PANEL_PROVIDERS: {
    erp: { defasagem: 'dado de ontem', compras: mocks.compras, resumo: mocks.resumo, credito: mocks.credito, frota: mocks.frota, status: mocks.status },
  },
}))

import { getClientCredit, getClientFleet, getClientPurchaseSummary, getClientPurchases, getSourceStatus } from '@/features/data-sources/panels/service'
import type { CompanyContext } from '@/lib/auth/context'

const ctx = { companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa' } as unknown as CompanyContext
const ERP = { id: 'f1', conector: 'erp', nome: 'ERP' }
const API = { id: 'f2', conector: 'api', nome: 'API de entrada' }
const ERP_STATUS = { ativo: true, estado: 'ok', mensagem: null, verificadoEm: null, sincronizadoEm: null, falha: null }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.compras.mockResolvedValue({ vinculado: true, itens: [], nextOffset: null })
  mocks.credito.mockResolvedValue({ vinculado: true })
  mocks.status.mockResolvedValue(ERP_STATUS)
})

describe('painéis da ficha pela fonte dona dos clientes', () => {
  it('fonte sem painéis (API de entrada) ou sem fonte: vazio, sem chamar provedor, e situação inativa', async () => {
    for (const source of [API, null]) {
      mocks.source.mockResolvedValue(source)
      expect(await getClientPurchases(ctx, 'c1')).toEqual({ vinculado: false, itens: [], nextOffset: null })
      expect((await getClientPurchaseSummary(ctx, 'c1')).vinculado).toBe(false)
      expect((await getClientCredit(ctx, 'c1')).vinculado).toBe(false)
      expect(await getClientFleet(ctx, 'c1')).toEqual({ vinculado: false, total: 0, modelos: [] })
      const status = await getSourceStatus(ctx.companyId)
      expect(status).toMatchObject({ ativo: false, legenda: null, paineis: [], fonte: source?.nome ?? null, conector: source?.conector ?? null })
    }
    expect(mocks.compras).not.toHaveBeenCalled()
    expect(mocks.credito).not.toHaveBeenCalled()
    expect(mocks.status).not.toHaveBeenCalled()
  })

  it('painel desligado pela empresa: rota vazia sem chamar o provedor; situação traz só os ligados, na ordem da empresa', async () => {
    mocks.source.mockResolvedValue({ ...ERP, paineis: [{ painel: 'frota', ativo: true }, { painel: 'credito', ativo: false }, { painel: 'compras', ativo: true }] })
    expect((await getClientCredit(ctx, 'c1')).vinculado).toBe(false)
    expect(mocks.credito).not.toHaveBeenCalled()
    expect((await getSourceStatus(ctx.companyId)).paineis).toEqual(['frota', 'compras'])
  })
})
