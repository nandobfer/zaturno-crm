import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ clientFind: vi.fn(), clientExists: vi.fn() }))

vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    exists: mocks.clientExists,
    find: (...a: unknown[]) => ({ select: () => ({ lean: () => Promise.resolve(mocks.clientFind(...a)) }) }),
  },
}))

import { optedOutContactIds } from '@/features/conversations/services/contact-opt-out'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'

describe('opt-out dos destinatários em lote', () => {
  beforeEach(() => {
    mocks.clientFind.mockReset()
    mocks.clientExists.mockReset()
  })

  it('opt-out do contato ou do cliente, com UMA consulta aos clientes (não uma por contato)', async () => {
    mocks.clientFind.mockReturnValue([{ _id: 'cli-bloqueado' }])
    const ids = await optedOutContactIds(COMPANY, [
      { _id: 'c1', optOutEm: new Date(), clientId: 'cli-ok' },
      { _id: 'c2', optOutEm: null, clientId: 'cli-bloqueado' },
      { _id: 'c3', optOutEm: null, clientId: 'cli-ok' },
      { _id: 'c4', optOutEm: null, clientId: 'cli-bloqueado' },
    ] as never)
    expect([...ids].sort()).toEqual(['c1', 'c2', 'c4'])
    expect(mocks.clientFind).toHaveBeenCalledTimes(1)
    expect(mocks.clientFind).toHaveBeenCalledWith({ _id: { $in: ['cli-bloqueado', 'cli-ok'] }, companyId: COMPANY, optOut: { $ne: null } })
    expect(mocks.clientExists).not.toHaveBeenCalled()
  })

  it('sem cliente a consultar, não vai ao banco', async () => {
    const ids = await optedOutContactIds(COMPANY, [{ _id: 'c1', optOutEm: new Date(), clientId: 'x' }, { _id: 'c2', optOutEm: null, clientId: null }] as never)
    expect([...ids]).toEqual(['c1'])
    expect(mocks.clientFind).not.toHaveBeenCalled()
  })
})
