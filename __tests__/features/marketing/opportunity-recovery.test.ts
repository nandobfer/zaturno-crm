import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/** Falha no meio da resolução com lead REUTILIZADO (ZC-93): mensagem e leads em memória, automação do funil real. */
type Doc = Record<string, unknown>
const state = vi.hoisted(() => ({ message: {} as Record<string, unknown>, leads: [] as Array<Record<string, unknown>>, failReply: false, failFinish: false, beforeClaim: null as null | (() => void), createLead: vi.fn(), order: [] as string[] }))
const chain = (value: unknown) => {
  const query = { sort: () => query, select: () => query, lean: async () => value }
  return query
}
const same = (a: unknown, b: unknown) => String(a ?? null) === String(b ?? null)
const matches = (doc: Doc, filter: Doc): boolean =>
  Object.entries(filter).every(([key, value]) => (key === '$or' ? (value as Doc[]).some((item) => matches(doc, item)) : Array.isArray(doc[key]) ? (doc[key] as unknown[]).some((item) => same(item, value)) : same(doc[key], value)))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/analytics/metrics', () => ({ observeOrigin: vi.fn(), observeOriginRecovery: vi.fn() }))
vi.mock('@/features/marketing/services/attribution-service', () => ({ associateOrigin: vi.fn() }))
vi.mock('@/features/campaigns/services/dispatch-opt-out', () => ({ removeClientFromActiveCampaigns: vi.fn() }))
vi.mock('@/features/funnel/services/lead-access', () => ({ recordLeadEvent: vi.fn(), publishLeadMoved: vi.fn() }))
vi.mock('@/features/funnel/services/funnel-board-service', async () => {
  const { DEFAULT_FUNNEL_BOARD } = await import('@/features/funnel/board')
  return { getFunnelBoard: async () => DEFAULT_FUNNEL_BOARD }
})
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain({ _id: 'c' }) } }))
vi.mock('@/features/funnel/services/lead-creation-service', () => ({
  createLead: state.createLead,
  findLeadCreatedBy: async () => null,
  findOpenLead: async (_company: string, { contactId }: { contactId: unknown }) => state.leads.find((lead) => lead.emAndamento && same(lead.contactId, contactId)) ?? null,
}))
vi.mock('@/lib/db/models/Lead', () => ({
  OPEN_LEAD_FILTER: { emAndamento: true },
  Lead: {
    findOne: (filter: Doc) => chain(state.leads.find((lead) => matches(lead, filter)) ?? null),
    updateOne: async (filter: Doc, update: { $set: Doc }) => {
      if (state.failReply) throw new Error('queda')
      state.order.push('resposta')
      Object.assign(state.leads.find((lead) => same(lead._id, filter._id))!, update.$set)
    },
    findOneAndUpdate: () => chain(null),
  },
}))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    findOne: () => chain({ marketing: state.message }),
    updateOne: async (filter: Doc, { $set }: { $set: Doc }) => {
      if (state.failFinish && $set['marketing.resolvida']) throw new Error('queda')
      if ($set['marketing.leadId']) state.beforeClaim?.()
      if ('marketing.leadId' in filter && !same(state.message.leadId, filter['marketing.leadId'])) return { modifiedCount: 0 }
      if ($set['marketing.leadId']) state.order.push('vinculo')
      for (const [key, value] of Object.entries($set)) state.message[key.replace('marketing.', '')] = value
      return { modifiedCount: 1 }
    },
  },
}))

import { settleOpportunity } from '@/features/marketing/services/recovery-service'

const COMPANY = new Types.ObjectId()
const CONTACT = new Types.ObjectId()
const CLIENT = new Types.ObjectId()
const message = () => ({ _id: new Types.ObjectId(), companyId: COMPANY, enviadaEm: new Date(), marketing: { ...state.message } as never })
const newLead = (clientId: Types.ObjectId | null) => ({ _id: new Types.ObjectId(), companyId: COMPANY, clientId, contactId: CONTACT, etapa: 'venda_quente', emAndamento: true, respondeuEm: null as Date | null })

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(state, { message: { estado: 'pendente', resolvida: false, leadId: null, criado: false, origem: null, evidencia: null, tentativas: 0 }, leads: [], failReply: false, failFinish: false, beforeClaim: null, order: [] })
})

describe.each([['cliente', CLIENT], ['contato sem cliente', null]])('retomada com lead reutilizado (%s)', (_label, clientId) => {
  const contact = { _id: CONTACT, clientId, filialId: null, optOutEm: null }

  it.each(['failReply', 'failFinish'] as const)('queda em %s: A encerrado e B ativo, a mensagem continua em A', async (failure) => {
    const a = newLead(clientId)
    state.leads = [a]
    state[failure] = true
    await expect(settleOpportunity(message(), contact as never, { skip: false })).rejects.toThrow('queda')
    state[failure] = false

    a.emAndamento = false
    const respondeuEm = a.respondeuEm
    const b = newLead(clientId)
    state.leads = [b, a]
    await settleOpportunity(message(), contact as never, { skip: false })
    expect(state.message).toMatchObject({ resolvida: true, criado: false })
    expect(String(state.message.leadId)).toBe(String(a._id))
    expect(b.respondeuEm).toBeNull()
    expect(a.respondeuEm).toBe(respondeuEm)
    expect(state.createLead).not.toHaveBeenCalled()
  })

  it('o vínculo é gravado antes da resposta', async () => {
    state.leads = [newLead(clientId)]
    await settleOpportunity(message(), contact as never, { skip: false })
    expect(state.order.slice(0, 2)).toEqual(['vinculo', 'resposta'])
  })
})

it('lead criado por outra entrada ao mesmo tempo também fica gravado na mensagem', async () => {
  const other = newLead(null)
  state.createLead.mockResolvedValue({ lead: other, created: false })
  state.failFinish = true
  await expect(settleOpportunity(message(), { _id: CONTACT, clientId: null, filialId: null, optOutEm: null } as never, { skip: false })).rejects.toThrow('queda')
  expect(String(state.message.leadId)).toBe(String(other._id))
})

it('mescla entre a escolha do lead e a gravação do vínculo: a retomada aplica a resposta ao sobrevivente', async () => {
  const a = newLead(null)
  const b: Doc = { ...newLead(CLIENT), leadsAbsorvidos: [a._id] }
  state.leads = [a]
  // A mescla remove A sem alcançar a mensagem, que ainda não apontava para ele.
  state.beforeClaim = () => { state.leads = [b] }
  state.failReply = true
  await expect(settleOpportunity(message(), { _id: CONTACT, clientId: null, filialId: null, optOutEm: null } as never, { skip: false })).rejects.toThrow('queda')
  expect(String(state.message.leadId)).toBe(String(a._id))

  state.failReply = false
  await settleOpportunity(message(), { _id: CONTACT, clientId: CLIENT, filialId: null, optOutEm: null } as never, { skip: false })
  expect(state.message).toMatchObject({ resolvida: true, criado: false })
  expect(b.respondeuEm).toBeInstanceOf(Date)
  expect(state.createLead).not.toHaveBeenCalled()
})
