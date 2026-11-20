import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  stored: null as Record<string, unknown> | null,
  findOneAndUpdate: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  agentInUse: false,
}))
const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, companyBranchChannel: (c: string, b: string) => `private-company-${c}-branch-${b}` }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain([{ _id: '111111111111111111111111' }]) } }))
vi.mock('@/features/sales-agent/services/agent-usage', () => ({ isSalesAgentInUse: vi.fn(async () => mocks.agentInUse) }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { distinct: async () => ['Pneus de carga', 'Serviços', ''] } }))
vi.mock('@/lib/db/models/DashboardSettings', () => ({
  DashboardSettings: {
    findOne: () => chain(mocks.stored),
    findOneAndUpdate: (filter: unknown, update: { $set: Record<string, unknown> }) => {
      mocks.findOneAndUpdate(filter, update)
      mocks.stored = { _id: 'ds1', ...update.$set }
      return chain(mocks.stored)
    },
  },
}))

import { dashboardSettingsSchema } from '@/features/dashboard-settings/schemas'
import { getDashboardSettings, updateDashboardSettings } from '@/features/dashboard-settings/services/dashboard-settings-service'
import { GET, PUT } from '@/app/api/[slug]/settings/dashboards/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const EXISTING = 'a10000000000000000000001'
const indicator = (patch: Record<string, unknown> = {}) => ({ nome: 'Itens vendidos', unidade: 'un', categorias: ['Pneus de carga'], ativo: true, ...patch })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.stored = null
  mocks.agentInUse = false
})

describe('configuração dos dashboards (aba Dashboards)', () => {
  it('sem configuração valem os padrões: nenhum indicador e prazo de 24 h; categorias vêm dos produtos', async () => {
    const dto = await getDashboardSettings(companyCtx(['admin']))
    expect(dto).toMatchObject({ prazoNaoEntregueHoras: 24, indicadoresVolume: [], categoriasDisponiveis: ['Pneus de carga', 'Serviços'], agenteVendedor: { carteira: 'lead' }, agenteEmUso: false })
  })

  it('Agente Vendedor: grava a carteira; sem o campo, mantém o que estava gravado; `funil` antigo é ignorado (issue #128)', async () => {
    mocks.agentInUse = true
    mocks.stored = { _id: 'ds1', prazoNaoEntregueHoras: 24, indicadoresVolume: [], agenteVendedor: { funil: 'independente', carteira: 'lead' } }
    const saved = await updateDashboardSettings(companyCtx(['admin']), { prazoNaoEntregueHoras: 24, indicadoresVolume: [], agenteVendedor: { carteira: 'destino' } })
    expect(saved).toMatchObject({ agenteVendedor: { carteira: 'destino' }, agenteEmUso: true })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: expect.objectContaining({ agenteVendedor: { carteira: 'lead' } }), depois: expect.objectContaining({ agenteVendedor: { carteira: 'destino' } }) }))
    const kept = await updateDashboardSettings(companyCtx(['admin']), { prazoNaoEntregueHoras: 12, indicadoresVolume: [] })
    expect(kept.agenteVendedor).toEqual({ carteira: 'destino' })
    expect(dashboardSettingsSchema.safeParse({ prazoNaoEntregueHoras: 24, indicadoresVolume: [], agenteVendedor: { carteira: 'outra' } }).success).toBe(false)
    expect(dashboardSettingsSchema.parse({ prazoNaoEntregueHoras: 24, indicadoresVolume: [], agenteVendedor: { funil: 'encadeado', carteira: 'lead' } }).agenteVendedor).toEqual({ carteira: 'lead' })
  })

  it('valida nome único (sem acento/caixa), categorias obrigatórias e prazo entre 1 e 168 h', () => {
    expect(dashboardSettingsSchema.safeParse({ prazoNaoEntregueHoras: 24, indicadoresVolume: [indicator(), indicator({ nome: 'ITENS VENDÍDOS' })] }).success).toBe(false)
    expect(dashboardSettingsSchema.safeParse({ prazoNaoEntregueHoras: 24, indicadoresVolume: [indicator({ categorias: [] })] }).success).toBe(false)
    expect(dashboardSettingsSchema.safeParse({ prazoNaoEntregueHoras: 0, indicadoresVolume: [] }).success).toBe(false)
    expect(dashboardSettingsSchema.safeParse({ prazoNaoEntregueHoras: 12, indicadoresVolume: [indicator()] }).success).toBe(true)
  })

  it('grava a configuração inteira: mantém o id de quem já existia, audita e avisa em tempo real', async () => {
    mocks.stored = { _id: 'ds1', prazoNaoEntregueHoras: 24, indicadoresVolume: [{ _id: EXISTING, ...indicator() }] }
    const dto = await updateDashboardSettings(companyCtx(['admin']), {
      prazoNaoEntregueHoras: 12,
      indicadoresVolume: [indicator({ id: EXISTING, nome: 'Pneus vendidos' }), indicator({ nome: 'Serviços feitos', categorias: ['Serviços'] })],
    })
    expect(dto.prazoNaoEntregueHoras).toBe(12)
    expect(dto.indicadoresVolume.map((item) => item.nome)).toEqual(['Pneus vendidos', 'Serviços feitos'])
    expect(dto.indicadoresVolume[0]!.id).toBe(EXISTING)
    expect(dto.indicadoresVolume[1]!.id).not.toBe(EXISTING)
    expect(mocks.findOneAndUpdate.mock.calls[0]![0]).toEqual({ companyId: IDS.companyA })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, entidade: 'ConfiguracaoDashboards', acao: 'ATUALIZAR', antes: expect.objectContaining({ prazoNaoEntregueHoras: 24 }), depois: expect.objectContaining({ prazoNaoEntregueHoras: 12 }) }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'dashboard-settings-updated', payload: {}, extraChannels: [`private-company-${IDS.companyA}-branch-111111111111111111111111`] }))
  })

  it('rota: ver exige settings.dashboards.view, alterar exige settings.dashboards.edit; slug sem acesso → 404', async () => {
    const params = { params: Promise.resolve({ slug: 'acme' }) }
    const put = () => new NextRequest('http://x/api/acme/settings/dashboards', { method: 'PUT', body: JSON.stringify({ prazoNaoEntregueHoras: 24, indicadoresVolume: [] }) })
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await GET(new NextRequest('http://x/api/acme/settings/dashboards'), params)).status).toBe(403)
    expect((await PUT(put(), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    expect((await PUT(put(), params)).status).toBe(200)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await GET(new NextRequest('http://x/api/acme/settings/dashboards'), params)).status).toBe(404)
  })
})
