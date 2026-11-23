import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Migração `funnel-columns` (ZC-29): `emAndamento` nos leads antigos, troca dos índices únicos de lead
 * ativo (REMOVE os antigos e só então cria os novos, que têm as mesmas chaves) e a permissão de
 * configurar o funil UMA vez no Gerente. Idempotente e sem derrubar o app.
 *
 * Os índices rodam numa coleção falsa que se comporta como o MongoDB anterior à 7.3: recusa criar um índice
 * com as mesmas chaves de outro já existente e filtro parcial diferente (`IndexKeySpecsConflict`). Assim o
 * teste falha se a ordem voltar a ser "cria antes de remover". Não há MongoDB real nos testes do projeto.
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
  /** Índices da coleção falsa: nome → chaves. */
  existing: new Map<string, string>(),
  /** Força a falha da criação (ex.: leads abertos duplicados). */
  createError: null as Error | null,
}))

const KEYS: Record<string, string> = {
  active_lead_per_client: 'companyId,clientId',
  active_lead_per_client_v2: 'companyId,clientId',
  active_lead_per_contact: 'companyId,contactId',
  active_lead_per_client_v3: 'companyId,clientId',
  active_lead_per_contact_v2: 'companyId,contactId',
}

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
      indexes: async () => (mocks.indexes(), [...mocks.existing.keys()].map((name) => ({ name }))),
      dropIndex: async (name: string) => {
        mocks.order.push(`drop:${name}`)
        mocks.dropIndex(name)
        mocks.existing.delete(name)
      },
    },
    createIndexes: async () => {
      mocks.order.push('createIndexes')
      mocks.createIndexes()
      if (mocks.createError) throw mocks.createError
      for (const name of ['active_lead_per_client_v3', 'active_lead_per_contact_v2']) {
        if (mocks.existing.has(name)) continue
        const clash = [...mocks.existing.entries()].find(([other, keys]) => other !== name && keys === KEYS[name])
        if (clash) throw Object.assign(new Error(`Index with name: ${clash[0]} already exists with a different filter`), { codeName: 'IndexKeySpecsConflict', code: 86 })
        mocks.existing.set(name, KEYS[name]!)
      }
    },
  },
  ACTIVE_LEAD_PER_CLIENT_INDEX: 'active_lead_per_client_v3',
  ACTIVE_LEAD_PER_CONTACT_INDEX: 'active_lead_per_contact_v2',
  LEGACY_ACTIVE_LEAD_INDEXES: ['active_lead_per_client', 'active_lead_per_client_v2', 'active_lead_per_contact'],
}))

import { backfillLeadOpenFlag, funnelColumnsMigration, grantFunnelColumnsPermission, swapLeadOpenIndexes } from '@/lib/db/migrations/funnel-columns'

const LEGACY = ['active_lead_per_client', 'active_lead_per_client_v2', 'active_lead_per_contact']

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.order = []
  mocks.collectionUpdateMany.mockResolvedValue({ modifiedCount: 3 })
  mocks.createError = null
  mocks.existing = new Map(LEGACY.map((name) => [name, KEYS[name]!]))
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

  it('troca os índices: REMOVE os antigos (mesmas chaves) e só então cria os novos, sem conflito', async () => {
    expect(await swapLeadOpenIndexes()).toEqual({ removidos: LEGACY, criados: true })
    expect(mocks.order).toEqual([...LEGACY.map((name) => `drop:${name}`), 'createIndexes'])
    expect([...mocks.existing.keys()].sort()).toEqual(['active_lead_per_client_v3', 'active_lead_per_contact_v2'])
  })

  it('criar os novos com os antigos de pé é recusado pelo banco (por isso a ordem importa)', async () => {
    const { Lead } = await import('@/lib/db/models/Lead')
    await expect((Lead as unknown as { createIndexes: () => Promise<void> }).createIndexes()).rejects.toMatchObject({ codeName: 'IndexKeySpecsConflict' })
  })

  it('já trocados: rodar de novo não remove nada e mantém os novos', async () => {
    await swapLeadOpenIndexes()
    mocks.order = []
    expect(await swapLeadOpenIndexes()).toEqual({ removidos: [], criados: true })
    expect(mocks.dropIndex).toHaveBeenCalledTimes(LEGACY.length)
  })

  it('se a criação falhar (leads abertos duplicados), a migração não derruba o boot e tenta de novo depois', async () => {
    mocks.createError = Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
    await expect(funnelColumnsMigration.run()).resolves.toBeUndefined()
    const { logger } = await import('@/lib/logger')
    expect(logger.error).toHaveBeenCalled()
    mocks.createError = null
    expect(await swapLeadOpenIndexes()).toEqual({ removidos: [], criados: true })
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
    mocks.order = []
    await funnelColumnsMigration.run()
    // Segunda vez: nada a remover; a criação é um no-op do Mongo com os índices já de pé.
    expect(mocks.order).toEqual(['createIndexes'])
    expect([...mocks.existing.keys()].sort()).toEqual(['active_lead_per_client_v3', 'active_lead_per_contact_v2'])
    expect(Array.from(mocks.markers.keys())).toEqual(['funnel-columns:grants'])
  })
})
