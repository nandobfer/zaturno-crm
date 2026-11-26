import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ updateMany: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: vi.fn() }))
vi.mock('@/lib/db/models/Assistant', () => ({ AssistantSession: { updateMany: mocks.updateMany }, AssistantMessage: {}, AssistantPendingAction: {} }))

import { reconcileStaleSessions, toMessageDto } from '@/features/assistant/server/sessions'
import { ASSISTANT_HEARTBEAT_STALE_MS, ASSISTANT_STALE_TURN_MS } from '@/features/assistant/constants'

beforeEach(() => vi.clearAllMocks())

describe('reconciliação de conversa presa em "respondendo"', () => {
  it('só da própria pessoa, só "running" sem processo vivo, vira erro acionável', async () => {
    const before = Date.now()
    await reconcileStaleSessions('999999999999999999999999', 'dddddddddddddddddddddddd')
    const [filter, update] = mocks.updateMany.mock.calls[0]!
    expect(String(filter.userId)).toBe('999999999999999999999999')
    expect(String(filter._id)).toBe('dddddddddddddddddddddddd')
    expect(filter.status).toBe('running')
    expect(update).toEqual({ $set: { status: 'error', lastError: 'stale', turnStartedAt: null, turnHeartbeatAt: null, stopRequestedAt: null } })
    // Registro antigo, sem batimento: pelo início do turno (ausente ou mais velho que o teto + folga).
    expect(filter.$or[1]).toEqual({ turnHeartbeatAt: null, turnStartedAt: null })
    expect((filter.$or[2].turnStartedAt.$lt as Date).getTime()).toBeLessThanOrEqual(before - ASSISTANT_STALE_TURN_MS + 50)
  })

  it('ZC-55: batimento parado há 30 s (reinício no meio do turno) fecha o turno órfão; batimento recente continua', async () => {
    const before = Date.now()
    await reconcileStaleSessions('999999999999999999999999')
    const [filter] = mocks.updateMany.mock.calls[0]!
    const heartbeatCutoff = (filter.$or[0].turnHeartbeatAt.$lt as Date).getTime()
    expect(heartbeatCutoff).toBeGreaterThanOrEqual(before - ASSISTANT_HEARTBEAT_STALE_MS)
    expect(heartbeatCutoff).toBeLessThanOrEqual(Date.now() - ASSISTANT_HEARTBEAT_STALE_MS)
    // Um batimento de 5 s atrás não cai no filtro.
    expect(new Date(before - 5_000).getTime() < heartbeatCutoff).toBe(false)
  })
})

describe('DTO da mensagem (ZC-25)', () => {
  const doc = { _id: 'm1', role: 'user' as const, kind: 'message' as const, text: 'Oi', parts: [], status: 'complete' as const, errorCode: null, createdAt: new Date('2026-11-23T12:00:00Z') }

  it('devolve o clientMessageId gravado para a tela casar o balão otimista', () => {
    expect(toMessageDto({ ...doc, clientMessageId: 'abc12345-xyz' } as never).clientMessageId).toBe('abc12345-xyz')
  })

  it('mensagem antiga, sem o campo, sai com null', () => {
    expect(toMessageDto(doc as never).clientMessageId).toBeNull()
  })
})
