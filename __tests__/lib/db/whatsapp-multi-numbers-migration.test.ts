import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  indexes: new Map<string, string[]>(),
  dropped: [] as string[],
  numbers: [] as Array<{ _id: unknown; companyId: unknown }>,
  numberUpdateMany: vi.fn(),
  createIndexes: vi.fn(),
  link: vi.fn(),
  roles: [] as Array<{ _id: string; companyId?: string; permissoes: string[] }>,
  recordAudit: vi.fn(),
}))

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('mongoose')>()
  const db = {
    collection: (name: string) => ({
      findOne: async ({ _id }: { _id: string }) => mocks.markers.get(_id) ?? null,
      updateOne: async ({ _id }: { _id: string }) => void mocks.markers.set(_id, { _id }),
      indexes: async () => (mocks.indexes.get(name) ?? []).map((index) => ({ name: index })),
      dropIndex: async (index: string) => {
        mocks.dropped.push(`${name}.${index}`)
        mocks.indexes.set(name, (mocks.indexes.get(name) ?? []).filter((item) => item !== index))
      },
    }),
  }
  return { ...actual, default: { ...actual.default, connection: { db } } }
})
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/whatsapp/numbers/link-number', () => ({ linkUnassignedToNumber: mocks.link }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({
  WhatsAppNumber: {
    updateMany: mocks.numberUpdateMany,
    find: () => ({ select: () => ({ sort: () => ({ lean: async () => mocks.numbers }) }) }),
    createIndexes: () => mocks.createIndexes('whatsapp_numbers'),
  },
}))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { createIndexes: () => mocks.createIndexes('conversations') } }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { createIndexes: () => mocks.createIndexes('campaigns') } }))
vi.mock('@/lib/db/models/Role', () => ({
  Role: {
    find: (filter: { permissoes: { $in: string[]; $nin: string[] } }) => ({
      select: () => ({ lean: async () => mocks.roles.filter((role) => filter.permissoes.$in.some((key) => role.permissoes.includes(key)) && !filter.permissoes.$nin.some((key) => role.permissoes.includes(key))) }),
    }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: string } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      role.permissoes = [...new Set([...role.permissoes, $addToSet.permissoes])]
      return { modifiedCount: 1 }
    },
  },
}))

import { migrateWhatsAppMultiNumbers, whatsappMultiNumbersMigration } from '@/lib/db/migrations/whatsapp-multi-numbers'
import { grantWhatsAppSelectPermission } from '@/lib/db/migrations/whatsapp-select-permission'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const A = new Types.ObjectId()
const B = new Types.ObjectId()
const NA = new Types.ObjectId()
const NB1 = new Types.ObjectId()
const NB2 = new Types.ObjectId()

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.dropped = []
  mocks.indexes = new Map([
    ['whatsapp_numbers', ['_id_', 'companyId_1', 'companyId_1_phoneNumberId_1']],
    ['conversations', ['_id_', 'companyId_1_contactId_1']],
  ])
  mocks.numbers = [{ _id: NA, companyId: A }, { _id: NB1, companyId: B }, { _id: NB2, companyId: B }]
  mocks.link.mockResolvedValue({ conversas: 3, campanhas: 1, configuracoes: 2 })
})

describe('migração whatsapp-multi-numbers (ZC-37)', () => {
  it('erro ao criar índice propaga sem remover os antigos; nova execução conclui', async () => {
    mocks.createIndexes.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('índice indisponível'))
    await expect(whatsappMultiNumbersMigration.run()).rejects.toThrow('índice indisponível')
    expect(mocks.dropped).toEqual([])
    expect(mocks.markers.size).toBe(0)
    await whatsappMultiNumbersMigration.run()
    expect(mocks.dropped).toEqual(['whatsapp_numbers.companyId_1', 'conversations.companyId_1_contactId_1'])
    expect(mocks.markers.has('whatsapp-multi-numbers')).toBe(true)
  })
  it('liga ao número de antes o que estava sem número, uma vez por empresa, e só então troca os índices únicos', async () => {
    const order: string[] = []
    mocks.link.mockImplementation(async () => (order.push('vinculo'), { conversas: 3, campanhas: 1, configuracoes: 2 }))
    mocks.createIndexes.mockImplementation(async (name: string) => void order.push(`indice:${name}`))
    const report = await migrateWhatsAppMultiNumbers()
    expect(mocks.numberUpdateMany).toHaveBeenCalledWith({ ativo: { $exists: false } }, { $set: { ativo: true } })
    expect(mocks.numberUpdateMany).toHaveBeenCalledWith({ rotulo: { $exists: false } }, { $set: { rotulo: null } })
    // O mais antigo de cada empresa (a ordem já vem por createdAt).
    expect(mocks.link.mock.calls.map(([companyId, numberId]) => [String(companyId), String(numberId)])).toEqual([
      [String(A), String(NA)],
      [String(B), String(NB1)],
    ])
    expect(report).toEqual({ empresasComNumero: 2, conversas: 6, campanhas: 2, configuracoes: 4 })
    expect(mocks.dropped).toEqual(['whatsapp_numbers.companyId_1', 'conversations.companyId_1_contactId_1'])
    expect(order.indexOf('indice:conversations')).toBeGreaterThan(order.lastIndexOf('vinculo'))
  })

  it('roda uma vez só; índice antigo já removido não quebra', async () => {
    mocks.indexes = new Map([['whatsapp_numbers', ['_id_']], ['conversations', ['_id_']]])
    expect(await migrateWhatsAppMultiNumbers()).not.toBeNull()
    expect(mocks.dropped).toEqual([])
    vi.clearAllMocks()
    expect(await migrateWhatsAppMultiNumbers()).toBeNull()
    expect(mocks.link).not.toHaveBeenCalled()
  })

  it('está no registro de migrações', () => {
    // O registro importa todas as migrações (e os modelos reais): conferido pelo código.
    const registry = readFileSync(join(process.cwd(), 'src/lib/db/migrations/registry.ts'), 'utf8')
    expect(registry).toMatch(/^\s+whatsappMultiNumbersMigration,$/m)
    expect(registry).toMatch(/^\s+whatsappSelectPermissionMigration,$/m)
  })
})

describe('migração whatsapp-select-permission (ZC-37)', () => {
  it('concede ativar/desativar números a quem já altera os números, uma vez, com auditoria', async () => {
    mocks.roles = [
      { _id: 'r-admin', permissoes: ['*'] },
      { _id: 'r-diretoria', companyId: String(A), permissoes: ['settings.whatsapp.view', 'settings.whatsapp.edit'] },
      { _id: 'r-gerente', permissoes: ['settings.whatsapp.view'] },
    ]
    expect(await grantWhatsAppSelectPermission()).toBe(1)
    expect(mocks.roles[1]!.permissoes).toEqual(['settings.whatsapp.view', 'settings.whatsapp.edit', 'settings.whatsapp.select'])
    expect(mocks.roles[2]!.permissoes).toEqual(['settings.whatsapp.view'])
    expect(mocks.roles[0]!.permissoes).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', entidadeId: 'r-diretoria', depois: { permissoes: ['settings.whatsapp.select'] } }))
    mocks.roles[1]!.permissoes = ['settings.whatsapp.edit']
    expect(await grantWhatsAppSelectPermission()).toBe(0)
    expect(mocks.roles[1]!.permissoes).toEqual(['settings.whatsapp.edit'])
  })
})
