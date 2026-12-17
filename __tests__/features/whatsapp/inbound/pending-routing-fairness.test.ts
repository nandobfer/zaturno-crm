import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/** ZC-90 F24: a rotina de retomada alterna lotes entre as empresas e retoma de onde parou no ciclo seguinte. */

const A = new Types.ObjectId('aaaaaaaaaaaaaaaaaaaaaaaa')
const B = new Types.ObjectId('bbbbbbbbbbbbbbbbbbbbbbbb')

const mocks = vi.hoisted(() => ({ finds: [] as string[] }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: () => ({ select: () => ({ lean: async () => [{ _id: B }, { _id: A }] }) }) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: {} }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: {} }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    // Cada consulta "custa" 15 s do orçamento de 40 s. A empresa A tem pendências sem fim; a B, uma só.
    find: (filter: { companyId: Types.ObjectId }) => {
      mocks.finds.push(String(filter.companyId))
      vi.setSystemTime(Date.now() + 15_000)
      const company = filter.companyId
      const size = String(company) === String(A) ? 50 : 1
      const rows = Array.from({ length: size }, () => ({ _id: new Types.ObjectId(), companyId: company, conversationId: new Types.ObjectId() }))
      const query = { sort: () => query, limit: () => query, lean: async () => rows }
      return query
    },
    // Reserva de outro executor em todas: nada é retomado (só a ordem de visita importa aqui).
    findOneAndUpdate: () => ({ lean: async () => null }),
  },
}))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishConversationUpdated: vi.fn() }))
vi.mock('@/features/conversations/services/conversation-assignment', () => ({ evaluateConversationOwner: vi.fn() }))
vi.mock('@/features/sales-agent/services/turn-service', () => ({ handleInboundForAgent: vi.fn() }))
vi.mock('@/features/sales-agent/services/session-service', () => ({ releaseReturnedConversation: vi.fn() }))
vi.mock('@/features/campaigns/services/campaign-lead-owner', () => ({ assignCampaignLeadsOfReply: vi.fn() }))
vi.mock('@/features/campaigns/dispatch/reply-attribution', () => ({ recordCampaignReply: vi.fn() }))
vi.mock('@/features/whatsapp/services/opt-out-service', () => ({ applyOptOut: vi.fn(), optOutOrigin: vi.fn(), priceContextFor: vi.fn() }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: vi.fn() }))

import { resetPendingRoutingCursor, runPendingInboundRouting } from '@/features/whatsapp/inbound/inbound-routing'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.parse('2026-12-17T10:00:00Z'))
  mocks.finds = []
  resetPendingRoutingCursor()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('rotina atendimento-encaminhamento-pendente', () => {
  it('a empresa A, sozinha, esgotaria o orçamento; a B ainda recebe um lote no mesmo ciclo', async () => {
    await runPendingInboundRouting(new Date())
    expect(mocks.finds.slice(0, 2)).toEqual([String(A), String(B)])
    expect(mocks.finds).toContain(String(B))
  })

  it('o ciclo seguinte começa depois da última empresa atendida (rodízio entre ciclos)', async () => {
    await runPendingInboundRouting(new Date())
    const last = mocks.finds[mocks.finds.length - 1]!
    mocks.finds = []
    await runPendingInboundRouting(new Date())
    expect(mocks.finds[0]).not.toBe(last)
  })
})
