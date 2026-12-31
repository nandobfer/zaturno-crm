import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ signals: vi.fn(), submissions: [] as unknown[] }))
vi.mock('@/lib/db/models/MarketingInteraction', () => ({ MarketingInteraction: { find: () => ({ lean: async () => [] }), updateMany: vi.fn() } }))
vi.mock('@/lib/db/models/MarketingEvidence', () => ({ MarketingEvidence: { deleteMany: vi.fn() } }))
vi.mock('@/lib/db/models/MarketingConsent', () => ({ MarketingConsent: { distinct: async () => mocks.submissions } }))
vi.mock('@/lib/db/models/MarketingWebConversionEvidence', () => ({ MarketingWebConversionEvidence: { deleteMany: mocks.signals } }))
vi.mock('@/features/marketing/services/journey-query', () => ({ refreshLeadOrigin: vi.fn() }))

import { closeInteractions } from '@/features/marketing/services/consent-effects'
import { consentOfSubmission } from '@/features/marketing/utils/eligibility'

/** Privacidade dos sinais do site (ZC-99). */

const companyId = new Types.ObjectId()

beforeEach(() => {
  vi.clearAllMocks()
  mocks.submissions = []
})

it('encerrar qualquer finalidade do envio apaga os sinais dele, só na empresa', async () => {
  const [consent, submission] = [new Types.ObjectId(), new Types.ObjectId()]
  mocks.submissions = [submission]
  await closeInteractions(String(companyId), [consent], new Date())
  expect(mocks.signals.mock.calls[0]![0]).toEqual({ companyId, $or: [{ consentId: { $in: [consent] } }, { submissaoId: { $in: [submission] } }] })
})

describe('autorização de um envio', () => {
  const policy = { versao: 0, prazos: { validadeAutorizacao: 365 }, revisoes: [] } as never
  const at = new Date('2026-12-31T12:00:00Z')
  const record = (submissaoId: string | null) => ({ estado: 'autorizada', finalidade: 'compartilhamento', manifestadaEm: new Date('2026-12-31T10:00:00Z'), registradaEm: new Date('2026-12-31T10:00:00Z'), validaAte: new Date('2027-12-31T10:00:00Z'), politicaVersao: 0, conflitoEm: null, encerramento: null, submissaoId }) as never

  it('a de outro formulário, ou a geral do contato, não libera os sinais', () => {
    expect(consentOfSubmission([record('envio-a')], policy, at, at, 'envio-a')).not.toBeNull()
    expect(consentOfSubmission([record('envio-b'), record(null)], policy, at, at, 'envio-a')).toBeNull()
  })
})
