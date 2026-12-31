import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ calls: [] as string[], tokens: [] as string[], scopes: {} as Record<string, { conexaoId: string; consentIds: string[] }>, asked: [] as Record<string, unknown>[] }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/transaction', () => ({ inTransaction: (run: (session: unknown) => unknown) => run(undefined) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/lib/db/models/MarketingMetaDispatch', () => ({ MarketingMetaDispatch: {} }))
vi.mock('@/lib/db/models/MarketingReconciliation', () => ({ MarketingReconciliation: { updateMany: vi.fn() } }))
vi.mock('@/lib/db/models/MarketingMetaDeparture', () => {
  type Where = { token?: { $in: string[] }; conexaoId?: unknown; consentIds?: { $in: unknown[] } }
  const reached = (token: string, where: Where) => {
    const scope = mocks.scopes[token] ?? { conexaoId: 'x', consentIds: ['c1'] }
    return (!where.token || where.token.$in.includes(token)) && (!where.conexaoId || String(where.conexaoId) === scope.conexaoId) && (!where.consentIds || where.consentIds.$in.some((id) => scope.consentIds.includes(String(id))))
  }
  return { MarketingMetaDeparture: { find: (where: Where) => ({ lean: async () => { mocks.asked.push(where as never); return mocks.tokens.filter((token) => reached(token, where)).map((token) => ({ token })) } }) } }
})
vi.mock('@/lib/db/models/MarketingSettings', () => {
  const doc = { ativo: true, ativadoEm: new Date(), finalidades: ['atribuicao', 'compartilhamento'], textos: ['atribuicao', 'compartilhamento'].map((finalidade) => ({ finalidade, versao: 1, texto: 'x', criadoEm: new Date(), criadoPor: 'u' })), versao: 1, usos: 0, updatedBy: 'u', updatedAt: new Date() }
  return { MarketingSettings: { findOne: () => ({ lean: async () => doc }), findOneAndUpdate: () => ({ lean: async () => { mocks.calls.push('gravou'); return doc } }) } }
})
vi.mock('@/lib/db/models/MarketingConsent', () => ({
  MarketingConsent: { find: () => ({ lean: async () => [{ _id: 'c1', finalidade: 'compartilhamento', estado: 'autorizada', manifestadaEm: new Date(0), registradaEm: new Date(0), registradaPor: 'x', politicaVersao: 0, validaAte: null }] }), updateMany: async () => { mocks.calls.push('gravou') } },
}))
vi.mock('@/lib/db/models/MarketingWebManifestation', () => ({ MarketingWebManifestation: { updateOne: async () => ({}) } }))
vi.mock('@/features/marketing/sites/services/web-privacy', () => ({ blockSharing: vi.fn(), discardByManifestation: vi.fn(), discardWebOrigins: vi.fn() }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { updateOne: async () => ({}) } }))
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
import { MarketingReconciliation } from '@/lib/db/models/MarketingReconciliation'
import { revokeFromSite } from '@/features/marketing/sites/services/web-consent'
import { updateMarketingSettings } from '@/features/marketing/services/settings-service'

/** Chamadas à Meta já autorizadas (ZC-100): desligar e revogar só concluem depois delas. */

const companyId = new Types.ObjectId()
const ctx = { companyId: String(companyId), auth: { userId: 'u', authId: 'a' }, can: () => true } as never
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

beforeEach(() => {
  mocks.calls = []
  mocks.tokens = []
  mocks.asked = []
  mocks.scopes = {}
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
    expect(mocks.asked[0]).toEqual({ companyId, $expr: { $gt: ['$ate', '$$NOW'] } })
  })

  it.each([
    ['desligar o compartilhamento', () => updateMarketingSettings(ctx, { versao: 1, finalidades: ['atribuicao'] } as never)],
    ['desligar o Marketing', () => updateMarketingSettings(ctx, { versao: 1, ativo: false } as never)],
    ['revogar a autorização', () => revokeConsent(ctx, 'c', 'compartilhamento')],
    ['revogar pelo site', () => revokeFromSite({ _id: new Types.ObjectId(), companyId, publicId: 'p' }, 'm1')],
  ])('%s: grava, espera a chamada terminar e só então conclui', async (_name, change) => {
    mocks.tokens = ['t1']
    const changed = change().then(() => { mocks.calls.push('concluiu') })
    await pause(150)
    expect(mocks.calls).toEqual(['gravou'])
    mocks.tokens = []
    await changed
    expect(mocks.calls.at(-1)).toBe('concluiu')
  })

  it('chamada de outro vínculo ou de outro contato não atrasa a pausa nem a revogação', async () => {
    const [own, other] = [new Types.ObjectId(), new Types.ObjectId()]
    mocks.tokens = ['alheia']
    mocks.scopes = { alheia: { conexaoId: String(other), consentIds: ['c9'] } }
    await awaitDepartures(companyId, { conexaoId: own })
    await revokeConsent(ctx, 'c', 'compartilhamento')
    expect(MarketingReconciliation.updateMany).toHaveBeenCalledWith({ companyId: ctx.companyId }, { $set: expect.objectContaining({ resultados: [], cursor: null, token: null, estado: 'pendente' }) }, expect.anything())
    expect(mocks.asked).toHaveLength(2)
    // A do próprio vínculo é esperada.
    let done = false
    const waiting = awaitDepartures(companyId, { conexaoId: other }).then(() => { done = true })
    await pause(20)
    expect(done).toBe(false)
    mocks.tokens = []
    await waiting
  })

  it('alteração que mantém o compartilhamento não espera', async () => {
    mocks.tokens = ['t1']
    await updateMarketingSettings(ctx, { versao: 1, textos: { compartilhamento: 'novo' } } as never)
    expect(mocks.asked).toEqual([])
  })
})
