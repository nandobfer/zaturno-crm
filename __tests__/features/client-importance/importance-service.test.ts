import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  clients: [] as Array<Record<string, unknown>>,
  purchases: [] as Array<{ _id: unknown; total: number }>,
  conector: null as string | null,
  stored: null as Record<string, unknown> | null,
  bulkWrite: vi.fn(),
  updateOne: vi.fn(),
  publishToChannels: vi.fn(),
  publishPortfoliosChanged: vi.fn(),
  recordAudit: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: mocks.publishToChannels, companyAllChannel: (id: string) => `private-company-${id}-all`, companyBranchChannel: (id: string, branch: string) => `private-company-${id}-branch-${branch}` }))
vi.mock('@/features/portfolios/services/events', () => ({ publishPortfoliosChanged: mocks.publishPortfoliosChanged }))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ getEntitySource: vi.fn(async () => (mocks.conector ? { id: 'f1', nome: 'Fonte', conector: mocks.conector } : null)) }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/lib/db/models/ClientPurchase', () => ({ ClientPurchase: { aggregate: vi.fn(async () => mocks.purchases) } }))
vi.mock('@/lib/db/models/PortfolioSettings', () => ({
  PortfolioSettings: { findOne: () => ({ select: () => ({ lean: async () => (mocks.stored ? { importancia: mocks.stored } : null) }) }), updateOne: mocks.updateOne },
}))
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: () => ({ select: () => ({ lean: async () => mocks.clients }) }),
    bulkWrite: mocks.bulkWrite,
    aggregate: vi.fn(async () => {
      const counts = new Map<string | null, number>()
      for (const client of mocks.clients) {
        const nivel = (client.importancia as { nivel?: string } | null)?.nivel ?? null
        counts.set(nivel, (counts.get(nivel) ?? 0) + 1)
      }
      return [...counts].map(([_id, total]) => ({ _id, total }))
    }),
  },
}))

import { recalculateCompanyImportance, revenueOf } from '@/features/client-importance/services/importance-service'
import { GET, PUT } from '@/app/api/[slug]/settings/portfolio-importance/route'
import { clientImportanceGrants } from '@/lib/db/migrations/client-importance'
import { catalog } from '@/lib/permissions/catalog'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const NOW = new Date('2026-10-27T12:00:00Z')
const oid = (n: number) => new Types.ObjectId(n.toString(16).padStart(24, '0'))
const written = () => mocks.bulkWrite.mock.calls.flatMap((call) => call[0] as Array<{ updateOne: { filter: { _id: Types.ObjectId }; update: { $set: { importancia: { nivel: string; faturamento12m: number } } } } }>)
const levelOf = (n: number) => written().find((op) => String(op.updateOne.filter._id) === String(oid(n)))?.updateOne.update.$set.importancia

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clients = []
  mocks.purchases = []
  mocks.conector = null
  mocks.stored = null
})

describe('faturamento de 12 meses', () => {
  it('total da fonte vale; sem ele, a soma do CRM', () => {
    expect(revenueOf(1500.555, 99)).toBe(1500.56)
    expect(revenueOf(null, 320)).toBe(320)
    expect(revenueOf(undefined, undefined)).toBe(0)
  })

  it('empresa sem ERP: soma das vendas convertidas no CRM em 12 meses (critério 4) e grava a importância', async () => {
    mocks.clients = [{ _id: oid(1) }, { _id: oid(2) }, { _id: oid(3) }, { _id: oid(4) }]
    mocks.purchases = [{ _id: oid(1), total: 8_000 }, { _id: oid(2), total: 1_500 }, { _id: oid(3), total: 500 }]
    const result = await recalculateCompanyImportance(IDS.companyA, NOW)
    expect(levelOf(1)).toMatchObject({ nivel: 'alta', faturamento12m: 8_000 })
    expect(levelOf(2)).toMatchObject({ nivel: 'media', faturamento12m: 1_500 })
    expect(levelOf(3)).toMatchObject({ nivel: 'baixa', faturamento12m: 500 })
    expect(levelOf(4)).toMatchObject({ nivel: 'sem_compra', faturamento12m: 0 })
    expect(result).toMatchObject({ clientes: 4, atualizados: 4, distribuicao: { alta: 1, media: 1, baixa: 1, sem_compra: 1 } })
    expect(mocks.publishToChannels).toHaveBeenCalledWith(expect.arrayContaining([`private-company-${IDS.companyA}-all`]), 'clients-importance-updated', {}, IDS.companyA)
  })


  it('grava só o que mudou e não publica sem mudança', async () => {
    mocks.clients = [{ _id: oid(1), importancia: { nivel: 'alta', faturamento12m: 500 } }]
    mocks.purchases = [{ _id: oid(1), total: 500 }]
    const result = await recalculateCompanyImportance(IDS.companyA, NOW)
    expect(result.atualizados).toBe(0)
    expect(mocks.bulkWrite).not.toHaveBeenCalled()
    expect(mocks.publishToChannels).not.toHaveBeenCalled()
  })
})

describe('Configurações › Carteira › Importância', () => {
  const params = { params: Promise.resolve({ slug: 'acme' }) }
  const put = (body: unknown) => new NextRequest('http://x/api/acme/settings/portfolio-importance', { method: 'PUT', body: JSON.stringify(body) })

  it('GET traz o padrão (80%, 95%, tarefa atrasada no topo) e a distribuição', async () => {
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria'], []))
    mocks.clients = [{ _id: oid(1), importancia: { nivel: 'alta' } }, { _id: oid(2) }]
    const res = await GET(new NextRequest('http://x/api/acme/settings/portfolio-importance'), params)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ corteAlta: 80, corteMedia: 95, atrasadasPrimeiro: true, distribuicao: { alta: 1, media: 0, baixa: 0, sem_compra: 1 } })
  })

  it('PUT grava, audita e recalcula na hora quando o corte muda (critério 3)', async () => {
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria'], []))
    mocks.clients = [{ _id: oid(1) }, { _id: oid(2) }, { _id: oid(3) }]
    mocks.purchases = [{ _id: oid(1), total: 40 }, { _id: oid(2), total: 30 }, { _id: oid(3), total: 30 }]
    const res = await PUT(put({ corteAlta: 70, corteMedia: 95, atrasadasPrimeiro: false }), params)
    expect(res.status).toBe(200)
    expect(mocks.updateOne).toHaveBeenCalledWith({ companyId: new Types.ObjectId(IDS.companyA) }, { $set: { importancia: { corteAlta: 70, corteMedia: 95, atrasadasPrimeiro: false }, updatedAt: expect.any(Date) } }, { upsert: true })
    expect(mocks.recordAudit.mock.calls[0]![0]).toMatchObject({ entidade: 'ConfiguracaoCarteira', acao: 'ATUALIZAR', antes: { importancia: { corteAlta: 80 } }, depois: { importancia: { corteAlta: 70 } } })
    // 40 (antes 0%) e 30 (antes 40%) ficam Alta com 70%; o empate de 30 também.
    expect([levelOf(1)?.nivel, levelOf(2)?.nivel, levelOf(3)?.nivel]).toEqual(['alta', 'alta', 'alta'])
  })

  it('404 sem acesso à empresa, 403 sem a permissão e 400 com corte inválido', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await PUT(put({ corteAlta: 70, corteMedia: 95, atrasadasPrimeiro: true }), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await PUT(put({ corteAlta: 70, corteMedia: 95, atrasadasPrimeiro: true }), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria'], []))
    expect((await PUT(put({ corteAlta: 90, corteMedia: 80, atrasadasPrimeiro: true }), params)).status).toBe(400)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })
})

describe('permissão "Alterar a Importância do cliente"', () => {
  it('está no catálogo, a Diretoria recebe pelo grupo e a migração dá a quem edita a aba Carteira', () => {
    expect(catalog.resolveGrants(['settings.portfolio.importance'])).toContain('settings.portfolio.importance')
    expect(getBootstrapRolePermissions('diretoria')).toContain('settings.portfolio.importance')
    expect(clientImportanceGrants(['settings.portfolio.edit'])).toEqual(['settings.portfolio.importance'])
    expect(clientImportanceGrants(['settings.portfolio.view'])).toEqual([])
    expect(clientImportanceGrants(['*'])).toEqual([])
  })
})
