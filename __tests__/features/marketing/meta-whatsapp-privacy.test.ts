import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ conversions: [] as Record<string, unknown>[], removed: [] as Array<[string, Record<string, unknown>]>, wake: vi.fn(), update: vi.fn() }))
const collection = vi.hoisted(() => (name: string) => ({ deleteMany: async (where: Record<string, unknown>) => { mocks.removed.push([name, where]); return { deletedCount: 1 } } }))
vi.mock('@/lib/db/models/Appointment', () => ({ Appointment: {} }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: {} }))
vi.mock('@/lib/db/models/LeadEvent', () => ({ LeadEvent: {} }))
vi.mock('@/lib/db/models/Message', () => ({ Message: {} }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: () => ({ lean: async () => [] }) } }))
vi.mock('@/lib/db/models/MarketingConversion', () => ({ MarketingConversion: { ...collection('ocorrencia'), find: () => ({ lean: async () => mocks.conversions }), updateOne: mocks.update } }))
vi.mock('@/lib/db/models/MarketingConversionAttempt', () => ({ MarketingConversionAttempt: collection('tentativa') }))
vi.mock('@/lib/db/models/MarketingConversionDelivery', () => ({ MarketingConversionDelivery: collection('processamento') }))
vi.mock('@/lib/db/models/MarketingConversionEvidence', () => ({ MarketingConversionEvidence: collection('comprovacao') }))
vi.mock('@/lib/db/models/MarketingConversionRevision', () => ({ MarketingConversionRevision: collection('revisao') }))
vi.mock('@/lib/db/models/MarketingMetaDispatch', () => ({ MarketingMetaDispatch: collection('envio') }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/enqueue', () => ({ wakeMetaDeliveries: mocks.wake }))

import { closeConversions, deleteConversions } from '@/features/marketing/conversions/services/conversion-privacy'
import { retentionTargets } from '@/features/marketing/services/policy-service'

/** Privacidade dos envios à Meta (ZC-100): revogar para o que não saiu; eliminar apaga também comprovações e envios. */

const companyId = new Types.ObjectId()
const [attribution, sharing] = [new Types.ObjectId(), new Types.ObjectId()]
const conversion = () => ({ _id: new Types.ObjectId(), leadId: new Types.ObjectId(), vigente: true, autorizacoes: [{ consentId: attribution, finalidade: 'atribuicao' }, { consentId: sharing, finalidade: 'compartilhamento' }] })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.removed = []
  mocks.conversions = [conversion()]
})

describe('revogação', () => {
  it('sem a atribuição, apaga a comprovação do WhatsApp e reavalia os envios', async () => {
    const ids = [mocks.conversions[0]!._id]
    await closeConversions(String(companyId), [attribution], 'autorizacao_encerrada')
    expect(mocks.removed).toEqual([['comprovacao', { companyId, conversionId: { $in: ids }, canal: 'whatsapp' }]])
    expect(mocks.wake.mock.calls[0]!.slice(0, 2)).toEqual([companyId, ids])
  })

  it('só o compartilhamento encerrado também reavalia, sem apagar a comprovação', async () => {
    await closeConversions(String(companyId), [sharing], 'autorizacao_encerrada')
    expect(mocks.removed[0]![1]).toMatchObject({ conversionId: { $in: [] } })
    expect(mocks.wake).toHaveBeenCalledTimes(1)
  })
})

describe('eliminação e prazo', () => {
  it('apaga comprovação e envio junto da ocorrência', async () => {
    await deleteConversions([mocks.conversions[0]!._id as Types.ObjectId])
    expect(mocks.removed.map(([name]) => name).sort()).toEqual(['comprovacao', 'envio', 'ocorrencia', 'processamento', 'revisao', 'tentativa'])
  })

  it('a comprovação segue o prazo de evidências, inclusive na estimativa de impacto', () => {
    expect(retentionTargets('retencaoEvidencias')).toHaveLength(3)
    expect(retentionTargets('retencaoJornada')).toHaveLength(2)
  })
})
