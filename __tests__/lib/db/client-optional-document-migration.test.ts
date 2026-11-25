import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  indexes: [] as Array<{ name: string; partialFilterExpression?: unknown }>,
  dropped: [] as string[],
  created: 0,
  createFails: false,
}))

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('mongoose')>()
  const db = {
    collection: () => ({
      indexes: async () => mocks.indexes,
      dropIndex: async (name: string) => {
        mocks.dropped.push(name)
        mocks.indexes = mocks.indexes.filter((index) => index.name !== name)
      },
    }),
  }
  return { ...actual, default: { ...actual.default, connection: { db } } }
})
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    createIndexes: async () => {
      if (mocks.createFails) throw new Error('IndexOptionsConflict')
      mocks.created += 1
      mocks.indexes = [...mocks.indexes.filter((index) => index.name !== 'companyId_1_documento_1'), { name: 'companyId_1_documento_1', partialFilterExpression: { documento: { $type: 'string' } } }]
      return []
    },
  },
}))

import { clientOptionalDocumentMigration, migrateClientDocumentIndex } from '@/lib/db/migrations/client-optional-document'

beforeEach(() => {
  mocks.indexes = [{ name: '_id_' }, { name: 'companyId_1_documento_1' }]
  mocks.dropped = []
  mocks.created = 0
  mocks.createFails = false
})

describe('migração do documento opcional do cliente (ZC-43)', () => {
  it('troca o índice único antigo (que contava os nulos) pelo parcial; na segunda vez não derruba nada', async () => {
    expect(await migrateClientDocumentIndex()).toBe(true)
    expect(mocks.dropped).toEqual(['companyId_1_documento_1'])
    expect(mocks.created).toBe(1)

    expect(await migrateClientDocumentIndex()).toBe(false)
    expect(mocks.dropped).toEqual(['companyId_1_documento_1'])
  })

  it('índice já parcial (ou instalação nova) não é derrubado', async () => {
    mocks.indexes = [{ name: '_id_' }, { name: 'companyId_1_documento_1', partialFilterExpression: { documento: { $type: 'string' } } }]
    expect(await migrateClientDocumentIndex()).toBe(false)
    expect(mocks.dropped).toEqual([])
    expect(mocks.created).toBe(1)
  })

  it('falha é relançada: o boot não segue com o índice errado', async () => {
    mocks.createFails = true
    await expect(clientOptionalDocumentMigration.run()).rejects.toThrow('IndexOptionsConflict')
  })

  it('roda antes de branch-erp-index, que chama Client.createIndexes() a cada boot', () => {
    const registry = readFileSync('src/lib/db/migrations/registry.ts', 'utf8')
    const list = registry.slice(registry.indexOf('registerMigrations('))
    expect(list.indexOf('clientOptionalDocumentMigration')).toBeGreaterThan(-1)
    expect(list.indexOf('clientOptionalDocumentMigration')).toBeLessThan(list.indexOf('branchErpIndexMigration'))
  })
})

describe('modelo do cliente', () => {
  it('índice único do documento é parcial (só documento string) e o documento não é obrigatório', async () => {
    const { Client } = await vi.importActual<typeof import('@/lib/db/models/Client')>('@/lib/db/models/Client')
    const index = Client.schema.indexes().find(([fields]) => 'documento' in fields && 'companyId' in fields)
    expect(index?.[1]).toMatchObject({ unique: true, partialFilterExpression: { documento: { $type: 'string' } } })
    expect(Client.schema.path('documento').isRequired).toBeFalsy()
    expect(new Client({ companyId: '64b000000000000000000001', razaoSocial: 'Sem documento', tipoPessoa: 'pj' }).validateSync()?.errors?.documento).toBeUndefined()
  })
})
