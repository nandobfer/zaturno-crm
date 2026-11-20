import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  stored: null as Record<string, unknown> | null,
  recordAudit: vi.fn(),
  publish: vi.fn(),
  portfolios: vi.fn(),
  requireCompany: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/features/portfolios/services/events', () => ({ publishPortfoliosChanged: mocks.portfolios }))
vi.mock('@/features/campaigns/services/campaign-template-service', () => ({ listApprovedTemplates: async () => ({ templates: [] }) }))
vi.mock('@/lib/db/models/PortfolioSettings', () => ({
  PortfolioSettings: {
    findOne: () => ({ select: () => ({ lean: async () => (mocks.stored ? { visitas: mocks.stored } : null) }) }),
    updateOne: async (_filter: unknown, update: { $set: { visitas: Record<string, unknown> } }) => {
      mocks.stored = update.$set.visitas
      return { modifiedCount: 1 }
    },
  },
}))

import { getVisitSettings, saveVisitSettings } from '@/features/visits/services/visit-settings-service'
import { visitSettingsSchema } from '@/features/visits/schemas'
import { PUT as settingsPut } from '@/app/api/[slug]/settings/visits/route'
import { companyCtx } from '../../helpers/auth'

const input = (overrides: Record<string, unknown> = {}) =>
  visitSettingsSchema.parse({ ativo: true, raioMetros: 500, checkinAtrasado: true, ciclo: { alta: 10, media: 30, baixa: 60, sem_compra: 90 }, motivosSemVenda: [{ id: 'preco', nome: 'Preço' }, { id: 'outro', nome: 'Outro' }], formulario: [], lembreteTemplate: null, ...overrides })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.stored = null
})

describe('Configurações › Carteira › Visitas (issue #51)', () => {
  it('padrão: desligado, raio de 300 m, ciclo 15/30/60/90 e os 5 motivos', async () => {
    const settings = await getVisitSettings('64b000000000000000000001')
    expect(settings).toMatchObject({ ativo: false, raioMetros: 300, checkinAtrasado: false, ciclo: { alta: 15, media: 30, baixa: 60, sem_compra: 90 }, formulario: [], lembreteTemplate: null })
    expect(settings.motivosSemVenda.map((item) => item.nome)).toEqual(['Preço', 'Sem estoque', 'Comprou de outro', 'Sem necessidade agora', 'Outro'])
  })

  it('salva, audita antes e depois e avisa as telas (carteira refaz ao ligar)', async () => {
    const saved = await saveVisitSettings(companyCtx(['admin']), input())
    expect(saved).toMatchObject({ ativo: true, raioMetros: 500, checkinAtrasado: true, ciclo: { alta: 10 } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ConfiguracaoCarteira', antes: { visitas: expect.objectContaining({ ativo: false }) }, depois: { visitas: expect.objectContaining({ ativo: true, raioMetros: 500, checkinAtrasado: true }) } }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'visits-settings-updated' }))
    expect(mocks.portfolios).toHaveBeenCalled()
    expect((await getVisitSettings('64b000000000000000000001')).ativo).toBe(true)
  })

  it('template que não está mais aprovado é recusado', async () => {
    await expect(saveVisitSettings(companyCtx(['admin']), input({ lembreteTemplate: { templateId: 'sumiu', variaveis: {} } }))).rejects.toMatchObject({ status: 409, code: 'TEMPLATE_UNAVAILABLE' })
  })

  it('sem settings.portfolio.visits a API recusa (403)', async () => {
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    const res = await settingsPut(new NextRequest('http://x/api/acme/settings/visits', { method: 'PUT', body: JSON.stringify(input()) }), { params: Promise.resolve({ slug: 'acme' }) })
    expect(res.status).toBe(403)
  })
})
