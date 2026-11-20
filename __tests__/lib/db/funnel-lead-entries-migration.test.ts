import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  roleUpdateOne: vi.fn(),
}))

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('mongoose')>()
  const db = {
    collection: () => ({
      findOne: async ({ _id }: { _id: string }) => mocks.markers.get(_id) ?? null,
      updateOne: async ({ _id }: { _id: string }) => void mocks.markers.set(_id, { _id }),
    }),
  }
  return { ...actual, default: { ...actual.default, connection: { db } } }
})
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db/models/Role', () => ({ Role: { updateOne: mocks.roleUpdateOne } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: {}, LEGACY_ACTIVE_LEAD_INDEX: 'active_lead_per_client' }))

import { FUNNEL_ENTRIES_GRANTS, grantFunnelEntryPermissions } from '@/lib/db/migrations/funnel-lead-entries'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roleUpdateOne.mockResolvedValue({ modifiedCount: 1 })
})

describe('migração funnel-lead-entries', () => {
  it('concede funnel.create/funnel.import aos cargos já salvos UMA vez (retirar depois não é desfeito)', async () => {
    expect(FUNNEL_ENTRIES_GRANTS).toEqual({ gerente: ['funnel.create', 'funnel.import'], vendedor: ['funnel.create'] })
    expect(await grantFunnelEntryPermissions()).toBe(2)
    expect(mocks.roleUpdateOne).toHaveBeenCalledWith({ slug: 'vendedor' }, { $addToSet: { permissoes: { $each: ['funnel.create'] } } })
    mocks.roleUpdateOne.mockClear()
    expect(await grantFunnelEntryPermissions()).toBe(0)
    expect(mocks.roleUpdateOne).not.toHaveBeenCalled()
  })
})
