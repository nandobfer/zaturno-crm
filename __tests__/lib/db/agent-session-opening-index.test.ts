import { beforeEach, describe, expect, it, vi } from 'vitest'

/** ZC-90: o índice único da mensagem que abriu o atendimento é criado e conferido no boot (migração). */

const mocks = vi.hoisted(() => ({ createIndex: vi.fn(), indexes: [] as Array<Record<string, unknown>> }))

vi.mock('@/lib/db/models/AgentSession', () => ({
  AgentSession: { collection: { createIndex: mocks.createIndex, listIndexes: () => ({ toArray: async () => mocks.indexes }) } },
}))

import { AGENT_SESSION_OPENING_INDEX, agentSessionOpeningIndexMigration } from '@/lib/db/migrations/agent-session-opening-index'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.indexes = []
})

describe('migração agent-session-opening-index', () => {
  it('cria o índice único parcial por empresa e mensagem de abertura e confere que existe', async () => {
    mocks.indexes = [{ name: '_id_' }, { name: AGENT_SESSION_OPENING_INDEX, unique: true }]
    await agentSessionOpeningIndexMigration.run()
    expect(mocks.createIndex).toHaveBeenCalledWith(
      { companyId: 1, aberturaMensagemId: 1 },
      { name: AGENT_SESSION_OPENING_INDEX, unique: true, partialFilterExpression: { aberturaMensagemId: { $type: 'objectId' } } },
    )
  })

  it('sem o índice único no banco, falha (o boot não libera o encaminhamento)', async () => {
    mocks.indexes = [{ name: AGENT_SESSION_OPENING_INDEX, unique: false }]
    await expect(agentSessionOpeningIndexMigration.run()).rejects.toThrow(AGENT_SESSION_OPENING_INDEX)
  })

  it('está registrada no boot', async () => {
    const { readFile } = await import('node:fs/promises')
    const source = await readFile(new URL('../../../src/lib/db/migrations/registry.ts', import.meta.url), 'utf8')
    expect(source.slice(source.indexOf('registerMigrations('))).toContain('agentSessionOpeningIndexMigration,')
  })
})
