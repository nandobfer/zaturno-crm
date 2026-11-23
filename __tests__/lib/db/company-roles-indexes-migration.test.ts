import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  indexes: [] as string[],
  dropped: [] as string[],
  created: 0,
}))

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('mongoose')>()
  const db = {
    collection: (name: string) => {
      if (name === 'schema_migrations') {
        return {
          findOne: async ({ _id }: { _id: string }) => mocks.markers.get(_id) ?? null,
          updateOne: async ({ _id }: { _id: string }) => void mocks.markers.set(_id, { _id }),
        }
      }
      return {
        indexes: async () => mocks.indexes.map((name) => ({ name })),
        dropIndex: async (name: string) => void mocks.dropped.push(name),
      }
    },
  }
  return { ...actual, default: { ...actual.default, connection: { db } } }
})
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db/models/Role', () => ({
  Role: {
    createIndexes: async () => {
      mocks.created += 1
      return []
    },
  },
}))

import { migrateCompanyRoleIndexes } from '@/lib/db/migrations/company-roles-indexes'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.indexes = ['_id_', 'slug_1']
  mocks.dropped = []
  mocks.created = 0
})

describe('migração dos índices dos perfis da empresa (ZC-26)', () => {
  it('tira o único `slug_1`, cria os índices novos ({ companyId, slug }) e roda uma vez', async () => {
    expect(await migrateCompanyRoleIndexes()).toBe(true)
    expect(mocks.dropped).toEqual(['slug_1'])
    expect(mocks.created).toBe(1)
    expect(await migrateCompanyRoleIndexes()).toBe(false)
    expect(mocks.created).toBe(1)
  })

  it('sem o índice antigo (instalação nova), cria os novos e não tenta remover nada', async () => {
    mocks.indexes = ['_id_']
    expect(await migrateCompanyRoleIndexes()).toBe(true)
    expect(mocks.dropped).toEqual([])
    expect(mocks.created).toBe(1)
  })
})
