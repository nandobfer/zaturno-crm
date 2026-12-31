import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ calls: [] as string[], tokens: [] as string[], asked: [] as Record<string, unknown>[] }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/transaction', () => ({ inTransaction: (run: (session: unknown) => unknown) => run(undefined) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/lib/db/models/MarketingMetaDispatch', () => ({
  MarketingMetaDispatch: { find: (where: { token?: { $in: string[] } }) => ({ lean: async () => { mocks.asked.push(where); return mocks.tokens.filter((token) => !where.token || where.token.$in.includes(token)).map((token) => ({ token })) } }) },
}))
vi.mock('@/lib/db/models/MarketingSettings', () => {
  const doc = { ativo: true, ativadoEm: new Date(), finalidades: ['atribuicao', 'compartilhamento'], textos: ['atribuicao', 'compartilhamento'].map((finalidade) => ({ finalidade, versao: 1, texto: 'x', criadoEm: new Date(), criadoPor: 'u' })), versao: 1, usos: 0, updatedBy: 'u', updatedAt: new Date() }
  return { MarketingSettings: { findOne: () => ({ lean: async () => doc }), findOneAndUpdate: () => ({ lean: async () => { mocks.calls.push('gravou'); return doc } }) } }
})
vi.mock('@/lib/db/models/MarketingConsent', () => ({
  MarketingConsent: { find: () => ({ lean: async () => [{ _id: 'c1', finalidade: 'compartilhamento', estado: 'autorizada', manifestadaEm: new Date(0), registradaEm: new Date(0), registradaPor: 'x', politicaVersao: 0, validaAte: null }] }), updateMany: async () => { mocks.calls.push('gravou') } },
}))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: () => ({ select: () => ({ lean: async () => [] }), lean: async () => [] }), countDocuments: async () => 0, exists: async () => null } }))
vi.mock('@/features/company-plan/services/company-plan-service', () => ({ getCompanyPlanContext: async () => ({ resolved: { plano: {} } }) }))
vi.mock('@/features/company-plan/utils/resolve', () => ({ planLimitOf: () => 1 }))
vi.mock('@/features/marketing/services/access', () => ({ assertCanConfigureMarketing: vi.fn(), assertCanReadSettings: vi.fn(), assertMarketing: vi.fn(), findMarketingContact: async () => ({ _id: new Types.ObjectId(), nome: 'Ana' }) }))
vi.mock('@/features/marketing/services/events', () => ({ publishMarketingUpdated: async () => { mocks.calls.push('avisou') }, publishLeadOrigin: vi.fn() }))
vi.mock('@/features/marketing/services/policy-service', async (original) => ({ ...(await original<object>()), getRetentionPolicy: async () => ({ versao: 0, prazos: { retencaoComprovantes: 30, validadeAutorizacao: 365 }, revisoes: [] }) }))
vi.mock('@/features/marketing/services/consent-effects', () => ({ closeInteractions: async () => [] }))
vi.mock('@/features/marketing/conversions/services/conversion-privacy', () => ({ closeConversions: async () => [] }))

import { awaitDepartures } from '@/features/marketing/conversions/services/meta-departure'
import { revokeConsent } from '@/features/marketing/services/consent-service'
import { updateMarketingSettings } from '@/features/marketing/services/settings-service'

/** Chamadas à Meta já autorizadas (ZC-100): desligar e revogar só concluem depois delas. */

const companyId = new Types.ObjectId()
const ctx = { companyId: String(companyId), auth: { userId: 'u', authId: 'a' }, can: () => true } as never
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

beforeEach(() => {
  mocks.calls = []
  mocks.tokens = []
  mocks.asked = []
})

describe('espera das chamadas em curso', () => {
  it('espera só as autorizadas antes da mudança, na empresa e pelo relógio do banco', async () => {
    mocks.tokens = ['t1']
    let done = false
    const waiting = awaitDepartures(companyId).then(() => { done = true })
    await pause(150)
    expect(done).toBe(false)
    // Outra chamada começou por um vínculo que segue ativo: não prolonga a espera.
    mocks.tokens = ['t2']
    await waiting
    expect(mocks.asked[0]).toEqual({ companyId, situacao: 'transmitindo', $expr: { $gt: ['$saidaAte', '$$NOW'] } })
  })

  it.each([
    ['desligar o compartilhamento', () => updateMarketingSettings(ctx, { versao: 1, finalidades: ['atribuicao'] } as never)],
    ['desligar o Marketing', () => updateMarketingSettings(ctx, { versao: 1, ativo: false } as never)],
    ['revogar a autorização', () => revokeConsent(ctx, 'c', 'compartilhamento')],
  ])('%s: grava, espera a chamada terminar e só então conclui', async (_name, change) => {
    mocks.tokens = ['t1']
    const changed = change().then(() => { mocks.calls.push('concluiu') })
    await pause(150)
    expect(mocks.calls).toEqual(['gravou'])
    mocks.tokens = []
    await changed
    expect(mocks.calls.at(-1)).toBe('concluiu')
  })

  it('alteração que mantém o compartilhamento não espera', async () => {
    mocks.tokens = ['t1']
    await updateMarketingSettings(ctx, { versao: 1, textos: { compartilhamento: 'novo' } } as never)
    expect(mocks.asked).toEqual([])
  })
})
