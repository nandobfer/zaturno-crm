import { beforeEach, describe, expect, it, vi } from 'vitest'

/** ZC-90: o índice único da mensagem que abriu o atendimento é garantido e conferido no boot (migração). */

const mocks = vi.hoisted(() => ({ createIndex: vi.fn(), lists: [] as Array<Array<Record<string, unknown>> | Error> }))

vi.mock('@/lib/db/models/AgentSession', () => ({
  AgentSession: {
    collection: {
      createIndex: mocks.createIndex,
      listIndexes: () => ({
        toArray: async () => {
          const next = mocks.lists.length > 1 ? mocks.lists.shift()! : (mocks.lists[0] ?? [])
          if (next instanceof Error) throw next
          return next
        },
      }),
    },
  },
}))

import { AGENT_SESSION_OPENING_INDEX, agentSessionOpeningIndexMigration, isOpeningIndex } from '@/lib/db/migrations/agent-session-opening-index'

const opening = (over: Record<string, unknown> = {}) => ({ name: AGENT_SESSION_OPENING_INDEX, key: { companyId: 1, aberturaMensagemId: 1 }, unique: true, partialFilterExpression: { aberturaMensagemId: { $type: 'objectId' } }, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.lists = []
})

describe('migração agent-session-opening-index', () => {
  it('sem o índice: cria o único parcial com o nome automático e confere que ficou', async () => {
    mocks.lists = [[{ name: '_id_', key: { _id: 1 } }], [{ name: '_id_', key: { _id: 1 } }, opening()]]
    await agentSessionOpeningIndexMigration.run()
    expect(AGENT_SESSION_OPENING_INDEX).toBe('companyId_1_aberturaMensagemId_1')
    expect(mocks.createIndex).toHaveBeenCalledWith({ companyId: 1, aberturaMensagemId: 1 }, { name: AGENT_SESSION_OPENING_INDEX, unique: true, partialFilterExpression: { aberturaMensagemId: { $type: 'objectId' } } })
  })

  it('F19: o índice equivalente já existe com outro nome (revisão anterior): aceito, sem criar outro', async () => {
    mocks.lists = [[{ name: '_id_', key: { _id: 1 } }, opening({ name: 'agent_session_opening_message_unique' })]]
    await agentSessionOpeningIndexMigration.run()
    expect(mocks.createIndex).not.toHaveBeenCalled()
  })

  it('F21: coleção ainda inexistente (NamespaceNotFound, 26): segue para a criação e confere depois', async () => {
    mocks.lists = [Object.assign(new Error('ns does not exist'), { code: 26 }), [opening()]]
    await agentSessionOpeningIndexMigration.run()
    expect(mocks.createIndex).toHaveBeenCalledTimes(1)
  })

  it('outro erro na listagem continua derrubando a migração', async () => {
    mocks.lists = [Object.assign(new Error('sem permissão'), { code: 13 })]
    await expect(agentSessionOpeningIndexMigration.run()).rejects.toThrow('sem permissão')
    expect(mocks.createIndex).not.toHaveBeenCalled()
  })

  it('sem o índice único no banco depois da criação, falha (o boot não libera o encaminhamento)', async () => {
    mocks.lists = [[opening({ unique: false })]]
    await expect(agentSessionOpeningIndexMigration.run()).rejects.toThrow(AGENT_SESSION_OPENING_INDEX)
  })

  it('equivalência: mesma chave na mesma ordem, único e o mesmo filtro parcial', () => {
    expect(isOpeningIndex(opening())).toBe(true)
    expect(isOpeningIndex(opening({ unique: false }))).toBe(false)
    expect(isOpeningIndex(opening({ partialFilterExpression: undefined }))).toBe(false)
    expect(isOpeningIndex(opening({ key: { aberturaMensagemId: 1, companyId: 1 } }))).toBe(false)
  })

  it('está registrada no boot', async () => {
    const { readFile } = await import('node:fs/promises')
    const source = await readFile(new URL('../../../src/lib/db/migrations/registry.ts', import.meta.url), 'utf8')
    expect(source.slice(source.indexOf('registerMigrations('))).toContain('agentSessionOpeningIndexMigration,')
  })
})
