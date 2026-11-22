import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const db = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>> }))
const audit = vi.hoisted(() => vi.fn())

const match = (row: Record<string, unknown>, filter: Record<string, unknown>): boolean =>
  Object.entries(filter).every(([key, value]) => {
    if (key === '$or') return (value as Array<Record<string, unknown>>).some((item) => match(row, item))
    const current = row[key]
    if (value && typeof value === 'object' && '$gt' in (value as object)) return current instanceof Date && current > (value as { $gt: Date }).$gt
    if (value === null) return current === null || current === undefined
    return String(current) === String(value)
  })

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: audit }))
vi.mock('@/lib/db/models/PersonalApiToken', () => {
  class PersonalApiToken {
    [key: string]: unknown
    constructor(data: Record<string, unknown>) {
      Object.assign(this, { _id: new Types.ObjectId(), createdAt: new Date(), ultimoUsoEm: null, revogadoEm: null, ...data })
    }
    set() {}
    async save() {
      db.rows.push({ ...this })
    }
    toObject() {
      return { ...this }
    }
    static find(filter: Record<string, unknown>) {
      const result = db.rows.filter((row) => match(row, filter))
      return { sort: () => ({ lean: async () => result }) }
    }
    static async countDocuments(filter: Record<string, unknown>) {
      return db.rows.filter((row) => match(row, filter)).length
    }
    static async exists(filter: Record<string, unknown>) {
      return db.rows.some((row) => match(row, filter)) ? { _id: 'x' } : null
    }
    static findOneAndUpdate(filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) {
      const row = db.rows.find((item) => match(item, filter))
      const before = row ? { ...row } : null
      if (row) Object.assign(row, update.$set)
      return { lean: async () => before }
    }
    static findOne(filter: Record<string, unknown>) {
      return { select: () => ({ lean: async () => db.rows.find((row) => match(row, filter)) ?? null }) }
    }
    static async updateOne(filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) {
      const row = db.rows.find((item) => match(item, filter))
      if (row) Object.assign(row, update.$set)
    }
  }
  return { PersonalApiToken }
})

import { authenticatePersonalToken, createPersonalToken, hashPersonalToken, listPersonalTokens, revokePersonalToken } from '@/features/mcp/services/personal-tokens'
import { personalTokenInputSchema } from '@/features/mcp/schemas'
import { buildAuthContext } from '@/lib/auth/context'
import { makeUser, IDS } from '../../helpers/auth'

const auth = buildAuthContext(makeUser(['admin']))
const other = buildAuthContext(makeUser(['admin'], [], { _id: { toString: () => 'cccccccccccccccccccccccc' }, authId: 'auth-2' }))
const input = (overrides: Record<string, unknown> = {}) => personalTokenInputSchema.parse({ nome: 'OpenCode', acesso: 'escrita', ...overrides })

beforeEach(() => {
  db.rows.length = 0
  audit.mockClear()
})

describe('tokens pessoais do MCP', () => {
  it('gera ztn_… e grava só o hash; o valor existe apenas na resposta de criar', async () => {
    const { token, item } = await createPersonalToken(auth, input())
    expect(token).toMatch(/^ztn_[A-Za-z0-9_-]{40,}$/)
    expect(item.prefixo).toBe(token.slice(0, 12))
    const stored = db.rows[0]!
    expect(stored.hash).toBe(hashPersonalToken(token))
    expect(JSON.stringify(stored)).not.toContain(token)
    const listed = await listPersonalTokens(auth)
    expect(JSON.stringify(listed)).not.toContain(token)
    expect(JSON.stringify(listed)).not.toContain(String(stored.hash))
    expect(listed[0]).toMatchObject({ nome: 'OpenCode', acesso: 'escrita', dominios: [], ultimoUsoEm: null })
  })

  it('auditoria de criar e revogar sem valor nem hash', async () => {
    const { token, item } = await createPersonalToken(auth, input())
    await revokePersonalToken(auth, item.id)
    expect(audit.mock.calls.map(([call]) => call.acao)).toEqual(['CRIAR', 'EXCLUIR'])
    const text = JSON.stringify(audit.mock.calls)
    expect(text).not.toContain(token)
    expect(text).not.toContain(hashPersonalToken(token))
    expect(audit.mock.calls[0]![0]).toMatchObject({ entidade: 'TokenPessoal', userId: IDS.user })
  })

  it('expira em 90 dias por padrão; "nunca" fica sem expiração', async () => {
    const now = new Date('2026-11-22T12:00:00Z')
    const { item } = await createPersonalToken(auth, input(), now)
    expect(item.expiraEm).toBe('2027-02-20T12:00:00.000Z')
    const { item: forever } = await createPersonalToken(auth, input({ expiracao: 'nunca' }), now)
    expect(forever.expiraEm).toBeNull()
  })

  it('limite de 10 tokens ativos por pessoa (409 TOKEN_LIMIT)', async () => {
    for (let index = 0; index < 10; index++) await createPersonalToken(auth, input({ nome: `T${index}` }))
    await expect(createPersonalToken(auth, input({ nome: 'T11' }))).rejects.toMatchObject({ status: 409, code: 'TOKEN_LIMIT' })
  })

  it('"Gerar outro" revoga o anterior; revogar token de outra pessoa dá 404', async () => {
    const first = await createPersonalToken(auth, input())
    const second = await createPersonalToken(auth, input({ substituiTokenId: first.item.id }))
    expect((await listPersonalTokens(auth)).map((token) => token.id)).toEqual([second.item.id])
    expect(await authenticatePersonalToken(`Bearer ${first.token}`)).toEqual({ status: 'revoked' })
    await expect(revokePersonalToken(other, second.item.id)).rejects.toMatchObject({ status: 404 })
  })

  it('"Gerar outro" em paralelo: a segunda tentativa dá 404 sem criar token ativo a mais', async () => {
    const first = await createPersonalToken(auth, input())
    await createPersonalToken(auth, input({ substituiTokenId: first.item.id }))
    const before = db.rows.length
    await expect(createPersonalToken(auth, input({ substituiTokenId: first.item.id }))).rejects.toMatchObject({ status: 404 })
    expect(db.rows.length).toBe(before)
    expect(await listPersonalTokens(auth)).toHaveLength(1)
  })

  it('autenticação: inválido, revogado, expirado e válido (com último uso)', async () => {
    const now = new Date('2026-11-22T12:00:00Z')
    expect(await authenticatePersonalToken(null)).toEqual({ status: 'invalid' })
    expect(await authenticatePersonalToken('Bearer crm_x')).toEqual({ status: 'invalid' })
    expect(await authenticatePersonalToken('Bearer ztn_desconhecido')).toEqual({ status: 'invalid' })

    const ok = await createPersonalToken(auth, input({ acesso: 'leitura', dominios: ['clientes'] }), now)
    const result = await authenticatePersonalToken(`Bearer ${ok.token}`, now)
    expect(result).toMatchObject({ status: 'ok', token: { userId: IDS.user, authId: 'auth-1', acesso: 'leitura', dominios: ['clientes'] } })
    expect(db.rows[0]!.ultimoUsoEm).toEqual(now)

    const later = new Date('2027-03-01T00:00:00Z')
    expect(await authenticatePersonalToken(`Bearer ${ok.token}`, later)).toEqual({ status: 'expired' })

    await revokePersonalToken(auth, ok.item.id)
    expect(await authenticatePersonalToken(`Bearer ${ok.token}`, now)).toEqual({ status: 'revoked' })
  })

  it('valida o formulário: nome obrigatório e domínio conhecido', () => {
    expect(personalTokenInputSchema.safeParse({ nome: '', acesso: 'leitura' }).success).toBe(false)
    expect(personalTokenInputSchema.safeParse({ nome: 'X', acesso: 'leitura', dominios: ['integracoes'] }).success).toBe(false)
  })
})
