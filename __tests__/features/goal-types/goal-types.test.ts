import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, unknown> & { _id: string; companyId: string; chave: string; metrica: string | null; ordem: number }

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  rows: [] as Row[],
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value()) }
  return query
}
const matches = (row: Row, filter: Record<string, unknown>) =>
  Object.entries(filter).every(([key, value]) => {
    if (key === '_id' && value && typeof value === 'object' && '$ne' in value) return row._id !== String((value as { $ne: unknown }).$ne)
    if (key === 'metrica' && value && typeof value === 'object' && '$ne' in value) return row.metrica !== null
    return String(row[key]) === String(value)
  })

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, companyBranchChannel: (c: string, b: string) => `private-company-${c}-branch-${b}` }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/GoalType', () => {
  class GoalType {
    [key: string]: unknown
    constructor(data: Record<string, unknown>) {
      Object.assign(this, { _id: `n${mocks.rows.length}`.padEnd(24, '0'), ...data })
    }
    set() {}
    async save() {
      mocks.rows.push(this as unknown as Row)
    }
    toObject() {
      return { ...this }
    }
    static find(filter: Record<string, unknown>) {
      return chain(() => mocks.rows.filter((row) => matches(row, filter)))
    }
    static findOne(filter: Record<string, unknown>) {
      return chain(() => mocks.rows.filter((row) => matches(row, filter)).sort((a, b) => b.ordem - a.ordem)[0] ?? null)
    }
    static async exists(filter: Record<string, unknown>) {
      return mocks.rows.some((row) => matches(row, filter)) ? { _id: 'x' } : null
    }
    static async updateOne(filter: Record<string, unknown>, update: { $setOnInsert: Record<string, unknown> }) {
      if (!mocks.rows.some((row) => matches(row, filter))) mocks.rows.push({ _id: `d${mocks.rows.length}`.padEnd(24, '0'), companyId: String(filter.companyId), ...update.$setOnInsert, metrica: String(filter.metrica) } as Row)
    }
    static findOneAndUpdate(filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) {
      return chain(() => {
        const row = mocks.rows.find((item) => matches(item, filter))
        if (row) Object.assign(row, update.$set)
        return row ?? null
      })
    }
  }
  return { GoalType }
})

import { GET, POST } from '@/app/api/[slug]/settings/goal-types/route'
import { PATCH } from '@/app/api/[slug]/settings/goal-types/[id]/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const get = () => new NextRequest('http://x/api/acme/settings/goal-types')
const post = (body: unknown) => new NextRequest('http://x/api/acme/settings/goal-types', { method: 'POST', body: JSON.stringify(body) })
const patch = (body: unknown) => new NextRequest('http://x', { method: 'PATCH', body: JSON.stringify(body) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows = []
})

describe('tipos de meta (Configurações › Metas)', () => {
  it('lista com os três padrão criados na primeira leitura, uma vez só', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    const first = await (await GET(get(), params)).json()
    expect(first.data.map((item: { nome: string; padrao: boolean }) => [item.nome, item.padrao])).toEqual([
      ['Meta financeira', true],
      ['Meta de conversão', true],
      ['Meta de acionamento', true],
    ])
    await GET(get(), params)
    expect(mocks.rows).toHaveLength(3)
    expect(mocks.rows.every((row) => row.companyId === IDS.companyA)).toBe(true)
  })

  it('novo tipo (nome + tipo do valor), nome repetido sem acento/caixa → 409; audita e avisa em tempo real', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    const res = await POST(post({ nome: 'Meta de visitas', tipoValor: 'numero' }), params)
    expect(res.status).toBe(201)
    expect((await res.json()).data).toMatchObject({ nome: 'Meta de visitas', tipoValor: 'numero', metrica: null, padrao: false, ativo: true })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, entidade: 'TipoMeta', acao: 'CRIAR' }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'goal-types-updated' }))
    const dup = await POST(post({ nome: 'META DE VÍSITAS', tipoValor: 'moeda' }), params)
    expect(dup.status).toBe(409)
    expect((await POST(post({ nome: 'X', tipoValor: 'numero' }), params)).status).toBe(400)
  })

  it('editar: padrão muda nome e ativo, mas não o tipo do valor; desativar; id de outra empresa → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    await GET(get(), params)
    const financeira = mocks.rows.find((row) => row.metrica === 'financeira')!
    const res = await PATCH(patch({ nome: 'Vendas da campanha', tipoValor: 'numero', ativo: false }), { params: Promise.resolve({ slug: 'acme', id: financeira._id }) })
    expect(res.status).toBe(200)
    expect((await res.json()).data).toMatchObject({ nome: 'Vendas da campanha', tipoValor: 'moeda', ativo: false })
    expect((await PATCH(patch({ ativo: true }), { params: Promise.resolve({ slug: 'acme', id: 'ffffffffffffffffffffffff' }) })).status).toBe(404)
  })

  it('permissões: quem edita campanhas lê os tipos; alterar exige settings.goals.edit; slug sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await GET(get(), params)).status).toBe(200)
    expect((await POST(post({ nome: 'Meta de visitas', tipoValor: 'numero' }), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await GET(get(), params)).status).toBe(404)
  })
})
