import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Migração `funnel-columns` (ZC-29): `emAndamento` nos leads antigos, troca dos índices únicos de lead
 * ativo (CRIA os novos e só então remove os antigos) e a permissão de configurar o funil UMA vez no
 * Gerente. Idempotente e sem derrubar o app.
 */

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  collectionUpdateMany: vi.fn(),
  createIndexes: vi.fn(),
  indexes: vi.fn(),
  dropIndex: vi.fn(),
  roleFind: vi.fn(),
  roleUpdateOne: vi.fn(),
  roleCount: vi.fn(),
  recordAudit: vi.fn(),
  order: [] as string[],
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
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/models/Role', () => ({
  Role: {
    find: (...args: unknown[]) => {
      mocks.roleFind(...args)
      const query = {
        select: () => query,
        lean: async () => [{ _id: 'role-gerente', permissoes: ['funnel.view'] }],
      }
      return query
    },
    updateOne: mocks.roleUpdateOne,
    estimatedDocumentCount: mocks.roleCount,
  },
}))
vi.mock('@/lib/db/models/Lead', () => ({
  Lead: {
    collection: {
      updateMany: mocks.collectionUpdateMany,
      indexes: mocks.indexes,
      dropIndex: (name: string) => (mocks.order.push(`drop:${name}`), mocks.dropIndex(name)),
    },
    createIndexes: () => (mocks.order.push('createIndexes'), mocks.createIndexes()),
  },
  ACTIVE_LEAD_PER_CLIENT_INDEX: 'active_lead_per_client_v3',
  ACTIVE_LEAD_PER_CONTACT_INDEX: 'active_lead_per_contact_v2',
  LEGACY_ACTIVE_LEAD_INDEXES: ['active_lead_per_client', 'active_lead_per_client_v2', 'active_lead_per_contact'],
}))

import { backfillLeadOpenFlag, funnelColumnsMigration, grantFunnelColumnsPermission, swapLeadOpenIndexes } from '@/lib/db/migrations/funnel-columns'

const ALL_INDEXES = [
  { name: 'active_lead_per_client' },
  { name: 'active_lead_per_client_v2' },
  { name: 'active_lead_per_contact' },
  { name: 'active_lead_per_client_v3' },
  { name: 'active_lead_per_contact_v2' },
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.order = []
  mocks.collectionUpdateMany.mockResolvedValue({ modifiedCount: 3 })
  mocks.createIndexes.mockResolvedValue([])
  mocks.indexes.mockResolvedValue(ALL_INDEXES)
  mocks.roleFind.mockClear()
  mocks.roleUpdateOne.mockResolvedValue({ modifiedCount: 1 })
  mocks.roleCount.mockResolvedValue(3)
})

describe('migração funnel-columns', () => {
  it('preenche emAndamento: primeiro fechado (Convertido/Perdido/Opt-out), depois o resto como aberto', async () => {
    expect(await backfillLeadOpenFlag()).toEqual({ abertos: 3, fechados: 3 })
    expect(mocks.collectionUpdateMany.mock.calls[0]![0]).toEqual({ emAndamento: { $exists: false }, etapa: { $in: ['convertido', 'perdido', 'opt_out'] } })
    expect(mocks.collectionUpdateMany.mock.calls[0]![1]).toEqual({ $set: { emAndamento: false } })
    expect(mocks.collectionUpdateMany.mock.calls[1]![0]).toEqual({ emAndamento: { $exists: false } })
    expect(mocks.collectionUpdateMany.mock.calls[1]![1]).toEqual({ $set: { emAndamento: true } })
  })

  it('troca os índices: CRIA os novos e só então remove os antigos', async () => {
    expect(await swapLeadOpenIndexes()).toEqual({ removidos: ['active_lead_per_client', 'active_lead_per_client_v2', 'active_lead_per_contact'] })
    expect(mocks.order[0]).toBe('createIndexes')
    expect(mocks.order.slice(1)).toEqual(['drop:active_lead_per_client', 'drop:active_lead_per_client_v2', 'drop:active_lead_per_contact'])
  })

  it('se os índices novos não ficaram de pé, os antigos são mantidos e o erro vai para o log', async () => {
    mocks.indexes.mockResolvedValue([{ name: 'active_lead_per_client' }])
    expect(await swapLeadOpenIndexes()).toEqual({ removidos: [] })
    expect(mocks.dropIndex).not.toHaveBeenCalled()
  })

  it('concede funnel.columns.edit ao Gerente UMA vez (retirar depois não é desfeito) e audita', async () => {
    expect(await grantFunnelColumnsPermission()).toEqual({ perfisAtualizados: 1 })
    expect(mocks.roleUpdateOne).toHaveBeenCalledWith({ _id: 'role-gerente' }, { $addToSet: { permissoes: { $each: ['funnel.columns.edit'] } } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'role-gerente', depois: { permissoes: ['funnel.columns.edit'] } }))
    mocks.roleUpdateOne.mockClear()
    expect(await grantFunnelColumnsPermission()).toBeNull()
    expect(mocks.roleUpdateOne).not.toHaveBeenCalled()
  })

  it('sem cargos (bootstrap ainda não rodou) tenta de novo no próximo boot', async () => {
    mocks.roleCount.mockResolvedValue(0)
    expect(await grantFunnelColumnsPermission()).toBeNull()
    expect(mocks.markers.has('funnel-columns:grants')).toBe(false)
  })

  it('rodar de novo não duplica nem desfaz nada (idempotente)', async () => {
    await funnelColumnsMigration.run()
    const depois = mocks.order.length
    mocks.order = []
    await funnelColumnsMigration.run()
    expect(mocks.order.length).toBe(depois)
    expect(Array.from(mocks.markers.keys())).toEqual(['funnel-columns:grants'])
  })
})
