import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ updateMany: vi.fn() }))

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('mongoose')>()
  const connection = { db: { collection: () => ({ updateMany: mocks.updateMany }) } }
  return { ...actual, default: { ...actual.default, connection, Types: actual.Types }, connection }
})
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))

import { migrateProductPrices } from '@/lib/db/migrations/product-prices-by-uf'

type Stage = { $set?: Record<string, unknown>; $unset?: string }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updateMany.mockResolvedValue({ modifiedCount: 3 })
})

describe('migração product-prices-by-uf', () => {
  it('só toca produtos que ainda têm preco (idempotente)', async () => {
    expect(await migrateProductPrices()).toBe(3)
    expect(mocks.updateMany).toHaveBeenCalledWith({ preco: { $exists: true } }, expect.any(Array))
  })

  it('preco vira a linha "Todas as UFs" da condição base, desde o cadastro, e sai do documento', async () => {
    await migrateProductPrices()
    const [set, unset] = mocks.updateMany.mock.calls[0]![1] as Stage[]
    expect(JSON.stringify(set!.$set!.precos)).toContain('"uf":"*"')
    expect(JSON.stringify(set!.$set!.precos)).toContain('"valores":{"a_vista":"$preco"}')
    expect(JSON.stringify(set!.$set!.precos)).toContain('"$createdAt"')
    expect(unset).toEqual({ $unset: 'preco' })
  })

  it('origem: api quando criado pela API de entrada (system), senão manual', async () => {
    await migrateProductPrices()
    const [set] = mocks.updateMany.mock.calls[0]![1] as Stage[]
    expect(JSON.stringify(set!.$set!.origem)).toContain('{"$cond":[{"$eq":["$createdBy","system"]},"api","manual"]}')
  })
})
