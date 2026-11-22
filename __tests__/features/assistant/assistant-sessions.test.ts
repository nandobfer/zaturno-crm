import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ updateMany: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: vi.fn() }))
vi.mock('@/lib/db/models/Assistant', () => ({ AssistantSession: { updateMany: mocks.updateMany }, AssistantMessage: {}, AssistantPendingAction: {} }))

import { reconcileStaleSessions } from '@/features/assistant/server/sessions'
import { ASSISTANT_STALE_TURN_MS } from '@/features/assistant/constants'

beforeEach(() => vi.clearAllMocks())

describe('reconciliação de conversa presa em "respondendo"', () => {
  it('só da própria pessoa, só "running" sem processo vivo (início antigo ou ausente), vira erro acionável', async () => {
    const before = Date.now()
    await reconcileStaleSessions('999999999999999999999999', 'dddddddddddddddddddddddd')
    const [filter, update] = mocks.updateMany.mock.calls[0]!
    expect(String(filter.userId)).toBe('999999999999999999999999')
    expect(String(filter._id)).toBe('dddddddddddddddddddddddd')
    expect(filter.status).toBe('running')
    const cutoff = (filter.$or[1].turnStartedAt.$lt as Date).getTime()
    expect(cutoff).toBeLessThanOrEqual(before - ASSISTANT_STALE_TURN_MS + 50)
    expect(filter.$or[0]).toEqual({ turnStartedAt: null })
    expect(update).toEqual({ $set: { status: 'error', lastError: 'stale', turnStartedAt: null } })
  })
})
