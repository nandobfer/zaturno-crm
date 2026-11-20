import { beforeEach, describe, expect, it, vi } from 'vitest'

type RoleDoc = { _id: string; slug: string; permissoes: string[] }

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  roles: [] as RoleDoc[],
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
vi.mock('@/lib/db/models/Role', () => ({
  Role: {
    estimatedDocumentCount: async () => mocks.roles.length,
    find: ({ slug }: { slug: { $in: string[] } }) => ({
      select: () => ({ lean: async () => mocks.roles.filter((role) => slug.$in.includes(role.slug) && !role.permissoes.includes('*')) }),
    }),
    updateOne: async ({ _id }: { _id: string }, { $addToSet }: { $addToSet: { permissoes: { $each: string[] } } }) => {
      const role = mocks.roles.find((item) => item._id === _id)!
      const novas = $addToSet.permissoes.$each.filter((key) => !role.permissoes.includes(key))
      role.permissoes = [...role.permissoes, ...novas]
      return { modifiedCount: novas.length ? 1 : 0 }
    },
  },
}))

import { applyConversationReplyOthersPermission } from '@/lib/db/migrations/conversation-reply-others-permission'

const byslug = (slug: string) => mocks.roles.find((role) => role.slug === slug)!.permissoes

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.roles = [
    { _id: 'a1', slug: 'admin', permissoes: ['*'] },
    { _id: 'a2', slug: 'diretoria', permissoes: ['conversations.view', 'conversations.assign'] },
    { _id: 'a3', slug: 'gerente', permissoes: ['conversations.view', 'conversations.reply'] },
    { _id: 'a4', slug: 'supervisor', permissoes: ['conversations.view', 'conversations.reply'] },
    { _id: 'a5', slug: 'vendedor', permissoes: ['conversations.view', 'conversations.reply'] },
  ]
})

describe('migração conversation-reply-others-permission', () => {
  it('liga a permissão nova na Diretoria (com "Responder conversas"), no Gerente e no Supervisor', async () => {
    expect(await applyConversationReplyOthersPermission()).toEqual({ perfisAtualizados: 3 })
    expect(byslug('diretoria')).toEqual(['conversations.view', 'conversations.assign', 'conversations.reply_others', 'conversations.reply'])
    expect(byslug('gerente')).toContain('conversations.reply_others')
    expect(byslug('supervisor')).toContain('conversations.reply_others')
    expect(byslug('vendedor')).not.toContain('conversations.reply_others')
    expect(byslug('admin')).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', acao: 'ATUALIZAR', entidadeId: 'a3', depois: { permissoes: ['conversations.reply_others'] } }))
  })

  it('roda uma vez só: desligar depois em Perfis não é desfeito', async () => {
    await applyConversationReplyOthersPermission()
    mocks.roles.find((role) => role.slug === 'supervisor')!.permissoes = ['conversations.view', 'conversations.reply']
    expect(await applyConversationReplyOthersPermission()).toBeNull()
    expect(byslug('supervisor')).not.toContain('conversations.reply_others')
  })

  it('sem perfis (bootstrap ainda não rodou): não marca e tenta de novo depois', async () => {
    mocks.roles = []
    expect(await applyConversationReplyOthersPermission()).toBeNull()
    expect(mocks.markers.size).toBe(0)
  })
})
