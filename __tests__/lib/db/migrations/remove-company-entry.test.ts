import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ updateMany: vi.fn(), indexExists: vi.fn(), dropIndex: vi.fn() }))

vi.mock('@/lib/db/models/Company', () => ({
  Company: { collection: { updateMany: mocks.updateMany, indexExists: mocks.indexExists, dropIndex: mocks.dropIndex } },
}))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))

import { removeCompanyEntry, removeCompanyEntryMigration } from '@/lib/db/migrations/remove-company-entry'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updateMany.mockResolvedValue({ modifiedCount: 0 })
  mocks.indexExists.mockResolvedValue(false)
})

describe('migração remove-company-entry (#12)', () => {
  it('sem os campos nem o índice, não muda nada', async () => {
    expect(await removeCompanyEntry()).toBe(0)
    expect(mocks.indexExists).toHaveBeenCalledWith('entrada_1')
    expect(mocks.dropIndex).not.toHaveBeenCalled()
  })

  it('apaga empresa e filial de entrada só das empresas que têm algum dos campos e conta as alteradas', async () => {
    mocks.updateMany.mockResolvedValue({ modifiedCount: 3 })
    expect(await removeCompanyEntry()).toBe(3)
    expect(mocks.updateMany).toHaveBeenCalledWith(
      { $or: [{ entrada: { $exists: true } }, { filialEntradaId: { $exists: true } }] },
      { $unset: { entrada: '', filialEntradaId: '' } },
    )
  })

  it('com o índice entrada_1 presente, derruba o índice', async () => {
    mocks.indexExists.mockResolvedValue(true)
    await removeCompanyEntry()
    expect(mocks.dropIndex).toHaveBeenCalledWith('entrada_1')
  })

  it('falha no banco não derruba o boot: a migração registra e segue', async () => {
    mocks.updateMany.mockRejectedValue(new Error('down'))
    await expect(removeCompanyEntryMigration.run()).resolves.toBeUndefined()
  })
})
