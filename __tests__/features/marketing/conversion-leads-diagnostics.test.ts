import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { getDiagnostics, summarize } from '@/features/marketing/conversions/destinations/meta-conversion-leads/diagnostics-service'
import { mark } from '@/features/marketing/conversions/destinations/meta-conversion-leads/telemetry'
import { loadDestinations } from '@/features/marketing/conversions/services/conversion-destinations'
import type { CompanyContext } from '@/lib/auth/context'
import type { IMarketingConversionDelivery as Delivery } from '@/lib/db/models/MarketingConversionDelivery'
const mocks = vi.hoisted(() => ({ aggregate: vi.fn(), find: vi.fn(), observe: vi.fn(), update: vi.fn(), read: vi.fn(), warn: vi.fn() }))
vi.mock('@/lib/analytics/metrics', () => ({ observeStageMark: mocks.observe }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: mocks.warn }) }))
vi.mock('@/lib/db/models/MarketingConversion', () => ({
  MarketingConversion: { collection: { name: 'conversions' }, findOneAndUpdate: (filter: object) => ({ lean: () => mocks.update(filter) }), findOne: () => ({ lean: mocks.read }) },
}))
vi.mock('@/lib/db/models/MarketingConversionDelivery', () => ({
  MarketingConversionDelivery: { aggregate: mocks.aggregate, find: (filter: object) => ({ sort: () => ({ lean: () => mocks.find(filter) }) }) },
}))
vi.mock('@/lib/db/models/MarketingMetaDispatch', () => ({ MarketingMetaDispatch: { find: () => ({ lean: async () => [] }) } }))
vi.mock('@/lib/db/models/MarketingMetaWhatsAppConnection', () => ({ MarketingMetaWhatsAppConnection: { find: () => ({ lean: async () => [] }) } }))
vi.mock('@/features/marketing/conversions/destinations/meta-conversion-leads/connection-service', () => ({ findConnection: async () => ({ _id: 'c' }) }))
vi.mock('@/features/marketing/conversions/destinations/meta-conversion-leads/delivery-case', () => ({ loadStage: vi.fn() }))
vi.mock('@/features/marketing/conversions/destinations/meta-conversion-leads/delivery-service', () => ({ freshContext: vi.fn() }))
vi.mock('@/features/marketing/conversions/services/conversion-query', () => ({ findVisibleConversion: vi.fn() }))
vi.mock('@/features/marketing/services/access', () => ({ assertMarketing: vi.fn() }))
vi.mock('@/features/marketing/services/policy-service', () => ({ getRetentionPolicy: vi.fn(), CONVERSION_PATHS: {} }))
vi.mock('@/features/marketing/utils/expiration', () => ({ activeConditions: () => [{ ativo: true }] }))
vi.mock('@/features/agenda/services/agenda-access', () => ({ agendaItemFilter: vi.fn() }))
vi.mock('@/features/funnel/services/lead-access', () => ({ LEAD_SCOPE_FIELDS: {} }))
const companyId = new Types.ObjectId(),
  conversionId = new Types.ObjectId(),
  at = new Date()
const row = {
  companyId,
  conversionId,
  revisao: 1,
  modo: 'transmissao',
  situacao: 'aceito',
  impedimentos: [],
  transmitidaEm: at,
  marketing: { estado: 'feito', tentativas: 2 },
  formularioMeta: { elegivelEm: at, nome: 'Loja', etapa: 'Converted', datasetId: '1234', receiptId: new Types.ObjectId() },
} as unknown as Delivery
beforeEach(() => vi.clearAllMocks())
describe('Diagnóstico dos formulários', () => {
  it('separa produção de testes e preserva aceite após reconversão', () => {
    const d = summarize([
      { ...row, modo: 'simulacao', conversionId: new Types.ObjectId() },
      { ...row, modo: 'validacao_externa', conversionId: new Types.ObjectId() },
      row,
      { ...row, situacao: 'bloqueado', revisao: 2 },
    ])
    expect(d).toMatchObject({ elegiveis: 1, enviados: 1, ultima: at.toISOString(), situacoes: [{ total: 1 }] })
  })
  it('exige Funil, aplica os dois escopos e restringe a Agenda', async () => {
    const ctx = { companyId: String(companyId), can: () => false, scopedFilter: vi.fn(async (key: string) => ({ key })) } as unknown as CompanyContext
    expect(await getDiagnostics(ctx, 'c')).toBeNull()
    expect(mocks.aggregate).not.toHaveBeenCalled()
    mocks.aggregate.mockResolvedValue([])
    await getDiagnostics({ ...ctx, can: (key) => key === 'marketing.view' || key === 'funnel.view' }, 'c')
    const pipeline = mocks.aggregate.mock.calls[0]![0]
    expect(pipeline[0].$match).toMatchObject({ companyId, conexaoId: 'c', 'formularioMeta.ordem': { $type: 'number' } })
    expect(pipeline[2].$lookup.pipeline[0].$match.$and).toContainEqual({ $or: [{ appointmentId: null }, { appointmentId: { $in: [] } }] })
    expect(pipeline[4].$lookup.pipeline[0].$match.$and).toEqual([{ key: 'funnel.view' }, { key: 'marketing.view' }])
  })
  it('histórico identifica o estágio sem revelar o recebimento e preserva WhatsApp', async () => {
    mocks.find.mockResolvedValue([row, { ...row, formularioMeta: undefined, eventoMeta: 'Purchase' }])
    const result = await loadDestinations([{ companyId, _id: conversionId, revisao: 1 }])
    const list = result.get(String(conversionId))
    expect(list?.[0]?.formularioMeta).toEqual({ etapa: 'Converted', datasetId: '1234', proximaEm: null })
    expect(list?.[1]?.eventoMeta).toBe('Purchase')
    expect(JSON.stringify(list)).not.toContain('receiptId')
  })
  it('mantém o aceite original na reabertura e reconversão sem oferecer reprocessamento', async () => {
    mocks.find.mockResolvedValue([row])
    for (const revisao of [2, 3]) {
      const result = await loadDestinations([{ companyId, _id: conversionId, revisao }])
      expect(mocks.find.mock.lastCall![0].$or).toContainEqual({ conversionId: { $in: [conversionId] }, modo: 'transmissao', situacao: 'aceito', 'formularioMeta.ordem': { $type: 'number' } })
      expect(result.get(String(conversionId))).toMatchObject([{
        versaoAnterior: true, podeReprocessar: false, conferencia: null, transmitidaEm: at.toISOString(), eventoMeta: 'Converted', formularioMeta: { datasetId: '1234' },
      }])
    }
  })
  it('segue mescla e registra a recuperação uma vez, sem interromper em falha de coleta', async () => {
    mocks.update
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ marcosFormulario: ['elegivel', 'falhou', 'aceito'] })
      .mockResolvedValueOnce({ marcosFormulario: ['recuperado'] })
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error())
    mocks.read.mockResolvedValueOnce({ consolidadaEm: new Types.ObjectId() }).mockResolvedValue(null)
    for (let n = 0; n < 3; n++) await mark(companyId, conversionId, 'aceito')
    expect(mocks.update.mock.calls[0]![0]).toEqual({ companyId, _id: conversionId, consolidadaEm: null, marcosFormulario: { $ne: 'aceito', $all: ['elegivel'] } })
    expect(mocks.observe.mock.calls).toEqual([['aceito'], ['recuperado']])
    expect(mocks.warn).toHaveBeenCalledOnce()
  })
})
