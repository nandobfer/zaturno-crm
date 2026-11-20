import { beforeEach, describe, expect, it, vi } from 'vitest'

type RoleDoc = { _id: string; slug: string; permissoes: string[]; escopos?: string[] }

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  roles: [] as RoleDoc[],
  ordem: [] as string[],
  recordAudit: vi.fn(),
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
vi.mock('@/lib/db/models/Role', () => {
  const lean = <T,>(value: T) => ({ select: () => ({ lean: async () => value }), lean: async () => value })
  return {
    Role: {
      estimatedDocumentCount: async () => mocks.roles.length,
      exists: async ({ slug }: { slug: string }) => (mocks.roles.some((role) => role.slug === slug) ? { _id: 'x' } : null),
      findOne: ({ slug }: { slug: string }) => lean(mocks.roles.find((role) => role.slug === slug) ?? null),
      find: ({ slug }: { slug: { $in: string[] } }) => lean(mocks.roles.filter((role) => slug.$in.includes(role.slug) && !role.permissoes.includes('*'))),
      create: async (doc: Omit<RoleDoc, '_id'>) => {
        const created = { ...doc, _id: `0000000000000000000000${String(mocks.roles.length).padStart(2, '0')}` }
        mocks.roles.push(created)
        return created
      },
      updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: string } }) => {
        const role = mocks.roles.find((item) => item._id === _id)!
        if (role.permissoes.includes($addToSet.permissoes)) return { modifiedCount: 0 }
        role.permissoes = [...role.permissoes, $addToSet.permissoes]
        return { modifiedCount: 1 }
      },
    },
  }
})
vi.mock('@/lib/db/models/RoleHierarchy', () => ({
  RoleHierarchy: {
    findOne: () => ({ lean: async () => ({ ordem: mocks.ordem }) }),
    findOneAndUpdate: async (_filter: unknown, { $set }: { $set: { ordem: unknown[] } }) => {
      mocks.ordem = $set.ordem.map(String)
    },
  },
}))

import { applyConversationAssignPermissions, insertSupervisor } from '@/lib/db/migrations/conversation-assign-permissions'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'

const ADMIN = '0000000000000000000000a1'
const DIRETORIA = '0000000000000000000000a2'
const GERENTE = '0000000000000000000000a3'
const VENDEDOR = '0000000000000000000000a4'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: ADMIN, slug: 'admin', permissoes: ['*'] },
    { _id: DIRETORIA, slug: 'diretoria', permissoes: ['conversations.view'] },
    { _id: GERENTE, slug: 'gerente', permissoes: ['conversations.view', 'conversations.take', 'campaigns.view'] },
    { _id: VENDEDOR, slug: 'vendedor', permissoes: ['conversations.view'] },
  ]
  mocks.ordem = [ADMIN, DIRETORIA, GERENTE, VENDEDOR]
})

describe('migração conversation-assign-permissions', () => {
  it('cria o Supervisor logo abaixo do Gerente e concede conversations.assign ao Gerente e à Diretoria', async () => {
    expect(await applyConversationAssignPermissions()).toEqual({ supervisorCriado: true, perfisAtualizados: 2 })
    const supervisor = mocks.roles.find((role) => role.slug === 'supervisor')!
    expect(supervisor.escopos).toEqual(['empresa', 'filial'])
    expect(supervisor.permissoes).toEqual(getBootstrapRolePermissions('supervisor'))
    expect(supervisor.permissoes).toContain('conversations.assign')
    expect(mocks.ordem).toEqual([ADMIN, DIRETORIA, GERENTE, supervisor._id, VENDEDOR])
    const byId = Object.fromEntries(mocks.roles.map((role) => [role._id, role.permissoes]))
    expect(byId[GERENTE]).toContain('conversations.assign')
    expect(byId[DIRETORIA]).toContain('conversations.assign')
    expect(byId[VENDEDOR]).not.toContain('conversations.assign')
    expect(byId[ADMIN]).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', acao: 'CRIAR', entidadeId: supervisor._id }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', acao: 'ATUALIZAR', entidadeId: GERENTE, depois: { permissoes: ['conversations.assign'] } }))
  })

  it('idempotente: não duplica o Supervisor nem sobrescreve o que já existe; roda uma vez só', async () => {
    mocks.roles.push({ _id: '0000000000000000000000a5', slug: 'supervisor', permissoes: ['conversations.view'] })
    mocks.roles.find((role) => role.slug === 'gerente')!.permissoes.push('conversations.assign')
    expect(await applyConversationAssignPermissions()).toEqual({ supervisorCriado: false, perfisAtualizados: 1 })
    expect(mocks.roles.filter((role) => role.slug === 'supervisor')).toHaveLength(1)
    expect(mocks.roles.find((role) => role.slug === 'supervisor')!.permissoes).toEqual(['conversations.view'])
    // Marcador gravado: o Admin tira a chave depois e ela não volta.
    mocks.roles.find((role) => role.slug === 'diretoria')!.permissoes = ['conversations.view']
    expect(await applyConversationAssignPermissions()).toBeNull()
    expect(mocks.roles.find((role) => role.slug === 'diretoria')!.permissoes).toEqual(['conversations.view'])
  })

  it('sem cargos (bootstrap ainda não rodou): não marca e tenta de novo depois', async () => {
    mocks.roles = []
    expect(await applyConversationAssignPermissions()).toBeNull()
    expect(mocks.markers.size).toBe(0)
  })

  it('posição do Supervisor: depois do Gerente; sem Gerente, antes do Vendedor; sem os dois, no fim', () => {
    expect(insertSupervisor(['a', 'g', 'v'], { gerente: 'g', vendedor: 'v' }, 's')).toEqual(['a', 'g', 's', 'v'])
    expect(insertSupervisor(['a', 'v'], { gerente: null, vendedor: 'v' }, 's')).toEqual(['a', 's', 'v'])
    expect(insertSupervisor(['a'], { gerente: null, vendedor: null }, 's')).toEqual(['a', 's'])
    expect(insertSupervisor(['a', 's'], { gerente: null, vendedor: null }, 's')).toEqual(['a', 's'])
  })
})
