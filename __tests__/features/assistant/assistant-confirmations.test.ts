import { beforeEach, describe, expect, it, vi } from 'vitest'

const ACTION = 'cccccccccccccccccccccccc'
const SESSION = 'dddddddddddddddddddddddd'
const USER = '999999999999999999999999'

const mocks = vi.hoisted(() => ({
  pending: null as Record<string, unknown> | null,
  settings: { enabled: true, disabledTools: [] as string[] },
  runAppTool: vi.fn(async () => ({ ok: true, code: null, text: '{"ok":true}' })),
  sessionRunning: false,
}))

const lean = <T,>(value: T) => ({ lean: async () => value, select: () => ({ lean: async () => value }) })

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/crypto/secretBox', () => ({ encryptSecret: (value: string) => ({ v: value }), decryptSecret: (box: { v: string }) => box.v }))
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: async () => ({ settings: mocks.settings }) }))
vi.mock('@/features/assistant/server/turn-tools', () => ({ runAppTool: mocks.runAppTool, memoryToolsFor: () => [], callMcpTool: vi.fn() }))
vi.mock('@/lib/db/models/Assistant', () => ({
  AssistantSession: { exists: async () => (mocks.sessionRunning ? { _id: SESSION } : null) },
  AssistantMcpServer: { findById: () => lean(null) },
  AssistantMessage: { findById: () => lean(null), updateOne: vi.fn() },
  AssistantPendingAction: {
    findOne: () => lean(mocks.pending),
    // Reclama só se ainda estiver pendente (o banco faz isso atomicamente).
    findOneAndUpdate: (filter: { status: string }, update: { $set: Record<string, unknown> }) => {
      const current = mocks.pending
      const claimed = current && current.status === filter.status && (current.expiresAt as Date) > new Date()
      if (claimed) mocks.pending = { ...current, ...update.$set }
      return lean(claimed ? mocks.pending : null)
    },
    updateOne: async (_filter: unknown, update: { $set: Record<string, unknown> }) => {
      if (mocks.pending) mocks.pending = { ...mocks.pending, ...update.$set }
    },
  },
}))

import { decideAction } from '@/features/assistant/server/confirmations'

const identity = { userId: USER, authId: 'auth-1', displayName: 'Agente Titania', companyId: null }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings = { enabled: true, disabledTools: [] }
  mocks.sessionRunning = false
  mocks.pending = {
    _id: ACTION,
    sessionId: SESSION,
    userId: USER,
    messageId: 'nao-objectid',
    toolCallId: 'call-1',
    toolName: 'produtos_excluir',
    summary: 'Exclui um produto',
    input: JSON.stringify({ v: JSON.stringify({ input: { id: 'aaaaaaaaaaaaaaaaaaaaaaaa' } }) }),
    companySlug: 'acme',
    status: 'pending',
    expiresAt: new Date(Date.now() + 60_000),
  }
})

describe('confirmações do assistente (Confirmar/Cancelar no chat)', () => {
  it('confirmar executa pelo mesmo caminho do turno, com a empresa do pedido', async () => {
    const outcome = await decideAction(ACTION, 'confirm', identity)
    expect(outcome.status).toBe('confirmed')
    expect(mocks.runAppTool).toHaveBeenCalledWith(expect.objectContaining({ name: 'produtos_excluir' }), { id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }, expect.objectContaining({ companySlug: 'acme', sessionId: SESSION }))
  })

  it('a política vale também na execução confirmada: desligada depois do pedido → não executa', async () => {
    mocks.settings = { enabled: true, disabledTools: ['produtos_excluir'] }
    const outcome = await decideAction(ACTION, 'confirm', identity)
    expect(outcome.status).toBe('failed')
    expect(outcome.result?.code).toBe('FORBIDDEN')
    expect(mocks.runAppTool).not.toHaveBeenCalled()
  })

  it('duas decisões ao mesmo tempo: só uma executa; a outra recebe 409', async () => {
    const results = await Promise.allSettled([decideAction(ACTION, 'confirm', identity), decideAction(ACTION, 'confirm', identity)])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({ reason: expect.objectContaining({ status: 409 }) })
    expect(mocks.runAppTool).toHaveBeenCalledTimes(1)
  })

  it('cancelar não executa nada', async () => {
    expect((await decideAction(ACTION, 'cancel', identity)).status).toBe('cancelled')
    expect(mocks.runAppTool).not.toHaveBeenCalled()
  })

  it('confirmação vencida → 409 e nada é executado', async () => {
    mocks.pending = { ...mocks.pending!, expiresAt: new Date(Date.now() - 1000) }
    await expect(decideAction(ACTION, 'confirm', identity)).rejects.toMatchObject({ status: 409, code: 'ASSISTANT_ACTION_EXPIRED' })
    expect(mocks.runAppTool).not.toHaveBeenCalled()
  })

  it('com a conversa respondendo, a decisão espera (409) sem executar', async () => {
    mocks.sessionRunning = true
    await expect(decideAction(ACTION, 'confirm', identity)).rejects.toMatchObject({ status: 409, code: 'ASSISTANT_SESSION_BUSY' })
    expect(mocks.runAppTool).not.toHaveBeenCalled()
  })
})
