import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ where: vi.fn(), conversions: [] as unknown[], deliveries: [] as unknown[], leads: [] as unknown[] }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { distinct: async () => mocks.leads } }))
vi.mock('@/lib/db/models/MarketingConversion', () => ({ MarketingConversion: { find: (where: unknown) => { mocks.where(where); return { lean: async () => mocks.conversions } } } }))
vi.mock('@/lib/db/models/MarketingConversionDelivery', () => ({ MarketingConversionDelivery: { find: () => ({ lean: async () => mocks.deliveries }) } }))
vi.mock('@/features/funnel/services/lead-access', () => ({ leadScopeFilter: async () => ({}) }))
vi.mock('@/features/marketing/services/access', () => ({ assertMarketing: vi.fn() }))
vi.mock('@/features/marketing/services/policy-service', async () => ({ CONVERSION_PATHS: { marco: 'ocorridaEm', venceEm: 'venceEm', versao: 'politicaVersao' }, getRetentionPolicy: async () => (await import('@/features/marketing/utils/expiration')).FACTORY_POLICY }))
vi.mock('@/features/marketing/conversions/destinations/meta-web/connection-service', () => ({ findConnection: async () => ({ _id: new Types.ObjectId(), companyId }) }))

import { getDiagnostics } from '@/features/marketing/conversions/destinations/meta-web/diagnostics-service'
import { activeConditions, FACTORY_POLICY } from '@/features/marketing/utils/expiration'

/** Diagnóstico do vínculo da Meta Ads (ZC-99): o que venceu pela política da jornada não altera os números. */

const [companyId, kept, expired, leadId] = Array.from({ length: 4 }, () => new Types.ObjectId())
const now = new Date('2026-12-31T12:00:00Z')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.leads = [leadId]
  mocks.deliveries = [{ conversionId: kept, situacao: 'aceito', impedimentos: [], transmitidaEm: now }, { conversionId: expired, situacao: 'bloqueado', impedimentos: ['outro_canal'], transmitidaEm: null }]
  mocks.conversions = [{ _id: kept, leadId }]
})

describe('diagnóstico', () => {
  it('aplica o prazo da jornada e ignora o resultado vencido nos totais e impedimentos', async () => {
    const result = await getDiagnostics({ companyId: String(companyId), can: () => true } as never, 'c1', now)
    const conditions = activeConditions(FACTORY_POLICY, 'retencaoJornada', { marco: 'ocorridaEm', venceEm: 'venceEm', versao: 'politicaVersao' }, now)
    expect(conditions.length).toBeGreaterThan(0)
    expect(mocks.where.mock.calls[0]![0]).toMatchObject({ companyId, $and: conditions })
    expect(result).toMatchObject({ marcos: { total: 1, aceitos: 1, bloqueados: 0 }, impedimentos: [] })
  })
})
