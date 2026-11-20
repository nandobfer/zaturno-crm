import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  roles: [] as Array<{ _id: string; permissoes: string[] }>,
  roleUpdate: vi.fn(),
  recordAudit: vi.fn(),
  conversations: [] as Array<Record<string, unknown>>,
  evaluate: vi.fn(),
}))

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('mongoose')>()
  const collection = {
    findOne: async ({ _id }: { _id: string }) => mocks.markers.get(_id) ?? null,
    updateOne: async ({ _id }: { _id: string }) => void mocks.markers.set(_id, { _id }),
  }
  const connection = { db: { collection: () => collection } }
  return { ...actual, default: { ...actual.default, connection, Types: actual.Types }, connection }
})
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/db/models/Role', () => ({
  Role: {
    find: () => ({ select: () => ({ lean: async () => mocks.roles }) }),
    updateOne: mocks.roleUpdate,
  },
}))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    find: (filter: { _id?: unknown }) => ({ sort: () => ({ limit: () => ({ lean: async () => (filter._id ? [] : mocks.conversations) }) }) }),
  },
}))
vi.mock('@/features/conversations/services/conversation-assignment', () => ({ evaluateConversationOwner: mocks.evaluate }))
vi.mock('@/features/clients/services/purchase-status-service', () => ({ getPurchaseRules: vi.fn(async () => ({})) }))

import { backfillBolsao, grantBolsaoPermission } from '@/lib/db/migrations/bolsao'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'r-vendedor', permissoes: ['conversations.view', 'conversations.take'] },
    { _id: 'r-diretoria', permissoes: ['conversations.view'] },
    { _id: 'r-sem-conversas', permissoes: ['funnel.view'] },
    { _id: 'r-ja-tem', permissoes: ['conversations.view', 'conversations.bolsao'] },
  ]
  mocks.roleUpdate.mockResolvedValue({ modifiedCount: 1 })
})

describe('migração do Bolsão', () => {
  it('concede conversations.bolsao uma única vez a quem já vê conversas, com auditoria por perfil', async () => {
    expect(await grantBolsaoPermission()).toBe(2)
    expect(mocks.roleUpdate.mock.calls.map(([filter]) => filter._id)).toEqual(['r-vendedor', 'r-diretoria'])
    expect(mocks.recordAudit).toHaveBeenCalledTimes(2)
    // Segunda execução: o marcador impede de devolver a permissão retirada pelo Admin.
    expect(await grantBolsaoPermission()).toBe(0)
    expect(mocks.roleUpdate).toHaveBeenCalledTimes(2)
  })

  it('avalia as conversas sem responsável por empresa e não repete depois de concluída', async () => {
    mocks.conversations = [
      { _id: 'a1', companyId: 'empresa-a' },
      { _id: 'a2', companyId: 'empresa-a' },
      { _id: 'b1', companyId: 'empresa-b' },
    ]
    mocks.evaluate.mockResolvedValueOnce('atribuida').mockResolvedValueOnce('bolsao').mockResolvedValueOnce('bolsao')
    expect(await backfillBolsao()).toEqual({ 'empresa-a': { atribuida: 1, bolsao: 1 }, 'empresa-b': { atribuida: 0, bolsao: 1 } })
    expect(mocks.evaluate).toHaveBeenCalledWith(expect.objectContaining({ _id: 'a1' }), expect.objectContaining({ origem: 'migracao' }))
    expect(await backfillBolsao()).toEqual({})
    expect(mocks.evaluate).toHaveBeenCalledTimes(3)
  })
})
